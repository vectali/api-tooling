using Microsoft.Extensions.DependencyInjection;
using Vectali.Client;
using Vectali.Client.Extensions;

static void Check(bool ok) { if(!ok) throw new Exception("SDK contract assertion failed"); }
static VectaliClient Client(string token) => new(token, Environment.GetEnvironmentVariable("VECTALI_TEST_ORIGIN")!);
var services = new ServiceCollection();
services.AddVectali("test-valid", Environment.GetEnvironmentVariable("VECTALI_TEST_ORIGIN")!);
using var provider = services.BuildServiceProvider();
var c = provider.GetRequiredService<VectaliClient>();
Check((await c.HealthAsync()).Ok);Check((await c.GetAllowanceAsync()).ApiCredits.Available==2);
Guid id=Guid.Empty;
var path=Environment.GetEnvironmentVariable("VECTALI_TEST_IMAGE")!;
var image=File.ReadAllBytes(path);
for(int i=0;i<3;i++) {
 using var stream=new MemoryStream(image);
 var result=i==0?await c.ConvertAsync(path,idempotencyKey:"fixture-idempotency-001"):
  i==1?await c.ConvertAsync(image,"sticker.png",idempotencyKey:"fixture-idempotency-001"):
  await c.ConvertAsync(stream,"sticker.png",idempotencyKey:"fixture-idempotency-001");
 Check(stream.CanRead);id=result.ConversionId;
 Check(result.ReusedResult==(i>0));Check((int)result.AllowanceUsedThisCall! ==(i==0?1:0));
}
foreach(var format in new[]{"svg","pdf","eps","dxf"})
 Check((await c.DownloadAsync(id,format)).SequenceEqual(new byte[]{37,80,68,70,0,128,255}));
foreach(var (token,status) in new[]{("test-revoked",401),("test-rate-limit",429),("test-redirect",302)}) {
 using var client=Client(token);
 try {await client.GetAllowanceAsync();throw new Exception("Expected HTTP error");}
 catch(VectaliException error) {
  Check((int)error.StatusCode==status);Check(error.Headers.GetValues("X-Vectali-Request-Id").First()=="fixture-request");
  if(status==429)Check(error.Headers.GetValues("Retry-After").First()=="20");
 }
}
using var revoked=Client("test-revoked");
try {await revoked.ConvertAsync(image,"sticker.png",idempotencyKey:"fixture-idempotency-001");throw new Exception("Expected error");}catch(VectaliException e){Check((int)e.StatusCode==401);}
try {await revoked.DownloadAsync(id,"pdf");throw new Exception("Expected error");}catch(VectaliException e){Check((int)e.StatusCode==401);}

var leftovers=Directory.GetFileSystemEntries(Environment.GetEnvironmentVariable("VECTALI_TEST_TEMP")!);
if(leftovers.Length>0)throw new Exception("Temporary files remain: "+string.Join(", ",leftovers));
