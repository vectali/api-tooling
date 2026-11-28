import com.vectali.client.ApiClient;
import com.vectali.client.ApiException;
import com.vectali.client.api.DefaultApi;
import java.net.URI;
import java.net.http.HttpClient;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Arrays;
import java.util.UUID;

class Verify {
 static void check(boolean ok) { if(!ok) throw new AssertionError("SDK contract assertion failed"); }
 static DefaultApi client(String token) {
  URI origin=URI.create(System.getenv("VECTALI_TEST_ORIGIN"));
  ApiClient c=new ApiClient();
  c.setScheme(origin.getScheme()); c.setHost(origin.getHost()); c.setPort(origin.getPort());c.setBasePath("");
  c.setHttpClientBuilder(HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER));
  c.setReadTimeout(Duration.ofSeconds(260));
  c.setRequestInterceptor(b->b.header("Authorization","Bearer "+token));
  return new DefaultApi(c);
 }
 public static void main(String[] args) throws Exception {
  var c=client("test-valid");check(Boolean.TRUE.equals(c.health().getOk()));check(c.getAllowance().getApiCredits().getAvailable()==2);
  UUID id=null;
  for(int i=0;i<2;i++) {
   var result=c.convertImage(Path.of(System.getenv("VECTALI_TEST_IMAGE")).toFile(),"fixture-idempotency-001");
   id=result.getConversionId();check(result.getReusedResult()==(i==1));
   check(result.getAllowanceUsedThisCall().getValue().toString().equals(Integer.toString(1-i)));
  }
  for(String format:new String[]{"svg","pdf","eps","dxf"}) {
   var file=c.getVector(id,format);try {check(Arrays.equals(Files.readAllBytes(file.toPath()),new byte[]{37,80,68,70,0,(byte)128,(byte)255}));}finally {Files.delete(file.toPath());}
  }
  String[] tokens={"test-revoked","test-rate-limit","test-redirect"};int[] statuses={401,429,302};
  for(int i=0;i<tokens.length;i++) {
   try{client(tokens[i]).getAllowance();throw new AssertionError("Expected HTTP error");}
   catch(ApiException e){check(e.getCode()==statuses[i]);check(e.getResponseHeaders().firstValue("x-vectali-request-id").orElse("").equals("fixture-request"));if(e.getCode()==429)check(e.getResponseHeaders().firstValue("retry-after").orElse("").equals("20"));}
  }
 }
}
