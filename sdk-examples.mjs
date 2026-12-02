export const examples = {
  go: `Install a tagged module: \`go get github.com/vectali/vectali-go@vVERSION\` (Go 1.23+).

\`\`\`go
config := vectali.NewConfiguration()
config.HTTPClient = &http.Client{Timeout: 260*time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
api := vectali.NewAPIClient(config).DefaultAPI
ctx := context.WithValue(context.Background(), vectali.ContextAccessToken, os.Getenv("VECTALI_API_KEY"))
image, err := os.Open("logo.png") // handle err
// Close image after the request; reopen it before a retry.
result, response, err := api.ConvertImage(ctx).Image(image).IdempotencyKey("your-unique-request-uuid").Execute()
// Check err and response.StatusCode before using result.
fmt.Println(result.ConversionId)
\`\`\``,
  java: `Build the checked-out tag with Java 11+ and Maven: \`mvn -Dmaven.test.skip=true package\`. Use the resulting JAR and its Maven dependencies in your application. The verification runner uses Java 21.

\`\`\`java
ApiClient client = new ApiClient();
client.setHttpClientBuilder(HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER));
client.setReadTimeout(Duration.ofSeconds(260));
client.setRequestInterceptor(b -> b.header("Authorization", "Bearer " + System.getenv("VECTALI_API_KEY")));
DefaultApi api = new DefaultApi(client);
Conversion result = api.convertImage(new File("logo.png"), "your-unique-request-uuid");
File pdf = api.getVector(result.getConversionId(), "pdf");
// Copy pdf to your destination and delete the temporary file.
\`\`\``,
  csharp: `Requires .NET 8+. Build with \`dotnet build src/Vectali.Client/Vectali.Client.csproj\`, then add that project as a project reference. The client returns typed response objects; check the status before using a success model.

\`\`\`csharp
var services = new ServiceCollection();
services.AddLogging();
services.AddApi(options => options.AddTokens(new BearerToken(Environment.GetEnvironmentVariable("VECTALI_API_KEY")!)));
using var provider = services.BuildServiceProvider();
var api = provider.GetRequiredService<IDefaultApi>();
using var image = File.OpenRead("logo.png");
var response = await api.ConvertImageAsync(new FileParameter(image, "logo.png", "image/png"), "your-unique-request-uuid");
if (!response.IsOk) throw new Exception($"Conversion failed: {response.StatusCode}");
var result = response.Ok()!;
var download = await api.GetVectorAsync(result.ConversionId, "pdf");
if (!download.IsOk) throw new Exception($"Download failed: {download.StatusCode}");
using var pdf = download.Ok()!;
using var destination = File.Create("logo.pdf");
await pdf.CopyToAsync(destination);
\`\`\`

The Vectali configuration extension sets a 260-second timeout and disables redirect following. Its enum converter uses the generated contract mappings for plan names. Import Vectali.Client.Api, Vectali.Client.Client, Vectali.Client.Extensions and Microsoft.Extensions.DependencyInjection.`,
  php: `Requires PHP 8.1+ with curl, JSON and mbstring. In the checked-out tag run \`composer install --no-scripts --no-plugins\` and load \`vendor/autoload.php\`.

\`\`\`php
$http = new GuzzleHttp\\Client(['timeout' => 260, 'allow_redirects' => false]);
$config = (new Vectali\\Configuration())->setAccessToken(getenv('VECTALI_API_KEY'));
$api = new Vectali\\Api\\DefaultApi($http, $config);
$result = $api->convertImage(new SplFileObject('logo.png', 'rb'), 'your-unique-request-uuid');
$pdf = $api->getVector($result->getConversionId(), 'pdf');
copy($pdf->getPathname(), 'logo.pdf');
// Release the SplFileObject and remove its temporary path when finished.
\`\`\``,
  ruby: `Requires Ruby 3.2+ for the locked dependency set and Bundler 4. In the checked-out tag run \`bundle install\` and use \`bundle exec ruby\`.

\`\`\`ruby
require_relative 'lib/vectali'
config = Vectali::Configuration.new
config.access_token = ENV.fetch('VECTALI_API_KEY')
config.timeout = 260
api = Vectali::DefaultApi.new(Vectali::ApiClient.new(config))
File.open('logo.png', 'rb') do |image|
  result = api.convert_image(image, idempotency_key: 'your-unique-request-uuid')
  pdf = api.get_vector(result.conversion_id, 'pdf')
  begin
    FileUtils.cp(pdf.path, 'logo.pdf') # require 'fileutils'
  ensure
    pdf.close
    File.unlink(pdf.path)
  end
end
\`\`\`

Faraday has no retry or redirect middleware enabled. Downloads return a closed Tempfile with a valid path; copy/read that path before deleting it.`,
};
