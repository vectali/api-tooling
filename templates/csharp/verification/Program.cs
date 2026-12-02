using Microsoft.Extensions.DependencyInjection;
using Vectali.Client.Api;
using Vectali.Client.Client;
using Vectali.Client.Extensions;

static void Check(bool ok) { if(!ok) throw new Exception("SDK contract assertion failed"); }
static ServiceProvider Provider(string token) {
 var services=new ServiceCollection();services.AddLogging();
 services.AddApi(options=>{
  options.AddTokens(new BearerToken(token));
  // This bearer-auth fixture does not use cookies (or host-domain discovery).
  options.AddApiHttpClients(c=>{c.BaseAddress=new Uri(Environment.GetEnvironmentVariable("VECTALI_TEST_ORIGIN")!);c.Timeout=TimeSpan.FromSeconds(260);},b=>b.ConfigurePrimaryHttpMessageHandler(()=>new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false}));
 });
 return services.BuildServiceProvider();
}
using var provider=Provider("test-valid");var c=provider.GetRequiredService<IDefaultApi>();
Check((await c.HealthAsync()).IsOk);Check((await c.GetAllowanceAsync()).Ok()!.ApiCredits.Available==2);
Guid id=Guid.Empty;
for(int i=0;i<2;i++) {
 using var file=File.OpenRead(Environment.GetEnvironmentVariable("VECTALI_TEST_IMAGE")!);
 var response=await c.ConvertImageAsync(new FileParameter(file,"sticker.png","image/png"),"fixture-idempotency-001");
 Check(response.IsOk);var result=response.Ok()!;id=result.ConversionId;
 Check(result.ReusedResult==(i==1));Check((int)result.AllowanceUsedThisCall! ==1-i);
}
foreach(var format in new[]{"svg","pdf","eps","dxf"}) {
 var response=await c.GetVectorAsync(id,format);Check(response.IsOk);
 using var stream=response.Ok()!;using var bytes=new MemoryStream();await stream.CopyToAsync(bytes);
 Check(bytes.ToArray().SequenceEqual(new byte[]{37,80,68,70,0,128,255}));
}
foreach(var (token,status) in new[]{("test-revoked",401),("test-rate-limit",429),("test-redirect",302)}) {
 using var p=Provider(token);var response=await p.GetRequiredService<IDefaultApi>().GetAllowanceAsync();
 Check((int)response.StatusCode==status);
 Check(response.Headers.GetValues("X-Vectali-Request-Id").First()=="fixture-request");
 if(status==429)Check(response.Headers.GetValues("Retry-After").First()=="20");
}
