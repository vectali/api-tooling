import com.vectali.client.ApiException;
import com.vectali.client.VectaliClient;
import java.io.ByteArrayInputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.UUID;

class Verify {
 static class Borrowed extends ByteArrayInputStream {
  boolean closed; Borrowed(byte[] bytes) { super(bytes); }
  @Override public void close() { closed=true; }
 }
 static void check(boolean ok) { if(!ok) throw new AssertionError("SDK contract assertion failed"); }
 static VectaliClient client(String token) { return new VectaliClient(token,System.getenv("VECTALI_TEST_ORIGIN")); }
 public static void main(String[] args) throws Exception {
  var c=client("test-valid");check(Boolean.TRUE.equals(c.health().getOk()));check(c.getAllowance().getApiCredits().getAvailable()==2);
  UUID id=null;
  byte[] image=Files.readAllBytes(Path.of(System.getenv("VECTALI_TEST_IMAGE")));
  for(int i=0;i<3;i++) {
   var stream=new Borrowed(image);
   var result=i==0?c.convert(Path.of(System.getenv("VECTALI_TEST_IMAGE")),"fixture-idempotency-001"):i==1?c.convert(image,"sticker.png","fixture-idempotency-001"):c.convert(stream,"sticker.png","fixture-idempotency-001");
   if(i==2) check(stream.available()==0 && !stream.closed);
   id=result.getConversionId();check(result.getReusedResult()==(i>0));
   check(result.getAllowanceUsedThisCall().getValue().toString().equals(Integer.toString(i==0?1:0)));
  }
  for(String format:new String[]{"svg","pdf","eps","dxf"}) {
   check(Arrays.equals(c.download(id,format),new byte[]{37,80,68,70,0,(byte)128,(byte)255}));
  }
  String[] tokens={"test-revoked","test-rate-limit","test-redirect"};int[] statuses={401,429,302};
  for(int i=0;i<tokens.length;i++) {
   try{client(tokens[i]).getAllowance();throw new AssertionError("Expected HTTP error");}
   catch(ApiException e){check(e.getCode()==statuses[i]);check(e.getResponseHeaders().firstValue("x-vectali-request-id").orElse("").equals("fixture-request"));if(e.getCode()==429)check(e.getResponseHeaders().firstValue("retry-after").orElse("").equals("20"));}
  }
  try { client("test-revoked").convert(image,"sticker.png","fixture-idempotency-001");throw new AssertionError(); } catch(ApiException e){check(e.getCode()==401);}
  try { client("test-revoked").download(id,"pdf");throw new AssertionError(); } catch(ApiException e){check(e.getCode()==401);}

  try { c.convert(new java.io.InputStream(){public int read() throws java.io.IOException {throw new java.io.IOException("test read failure");}},"sticker.png","fixture-idempotency-001");throw new AssertionError(); }
  catch(java.io.IOException expected) {check(expected.getMessage().equals("test read failure"));}
  // Check before JVM exit, so deleteOnExit cannot conceal a leak.
  try(var paths=Files.list(Path.of(System.getenv("VECTALI_TEST_TEMP")))) {check(paths.findAny().isEmpty());}

 }
}
