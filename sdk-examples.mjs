export const examples = {
  go: `Install a tagged module: \`go get github.com/vectali/vectali-go@vVERSION\` (Go 1.23+). Import vectali, context and os. In a function returning ([]byte, error):

\`\`\`go
client := vectali.NewClient(os.Getenv("VECTALI_API_KEY"))
result, err := client.Convert(context.Background(), "logo.png")
if err != nil { return nil, err }
return client.Download(context.Background(), result.ConversionId, "pdf")
\`\`\`

Convert accepts a path, []byte or io.Reader, with optional ConvertOptions{Filename, IdempotencyKey}. Readers stay open. Download and GetVector return []byte. ResponseError retains the HTTP response and wraps the transport error. WithBaseURL and WithTimeout are optional constructor settings.`,
  java: `Build the checked-out tag with Java 11+ and Maven: \`mvn -Dmaven.test.skip=true package\`. Use the resulting JAR and Maven dependencies. Import com.vectali.client.VectaliClient, java.nio.file.Path and java.nio.file.Files.

\`\`\`java
var client = new VectaliClient(System.getenv("VECTALI_API_KEY"));
var result = client.convert(Path.of("logo.png"));
byte[] pdf = client.download(result.getConversionId(), "pdf");
Files.write(Path.of("logo.pdf"), pdf);
\`\`\`

Convert accepts Path, byte[] or InputStream. Streams stay open. Bytes/streams accept filename and idempotencyKey overloads; paths accept an optional key. Download and getVector return byte[]. Optional constructor arguments set the base URL and timeout. ApiException retains status and response headers.`,
  csharp: `Requires .NET 8+. Build with \`dotnet build src/Vectali.Client/Vectali.Client.csproj\` and add a project reference.

\`\`\`csharp
using Vectali.Client;
using var client = new VectaliClient(Environment.GetEnvironmentVariable("VECTALI_API_KEY")!);
var result = await client.ConvertAsync("logo.png");
byte[] pdf = await client.DownloadAsync(result.ConversionId, "pdf");
await File.WriteAllBytesAsync("logo.pdf", pdf);
\`\`\`

ConvertAsync accepts paths, byte[] or Stream with optional filename, contentType and idempotencyKey. Borrowed streams stay open. DownloadAsync/GetVectorAsync return byte[]. Optional constructor arguments set baseUrl and timeout. VectaliException retains status, headers and the response body. For dependency injection, import Vectali.Client.Extensions and call services.AddVectali(apiKey), then resolve VectaliClient; the container disposes it.`,
  php: `Requires PHP 8.1+ with curl, JSON and mbstring. Run \`composer install --no-scripts --no-plugins\` in the checked-out tag.

\`\`\`php
require 'vendor/autoload.php';
$client = new Vectali\\Client(getenv('VECTALI_API_KEY'));
$result = $client->convert('logo.png');
$pdf = $client->download($result->getConversionId(), 'pdf');
file_put_contents('logo.pdf', $pdf);
\`\`\`

Convert accepts a path, binary string, SplFileObject or stream resource; optional filename and idempotencyKey are named arguments. Streams stay open. Download/getVector return a binary string in memory. Optional constructor arguments set baseUrl and timeout. ApiException retains status, response headers and body.`,
  ruby: `Requires Ruby 3.2+ and Bundler 4. Run \`bundle install\` in the checked-out tag and use \`bundle exec ruby\`.

\`\`\`ruby
require 'vectali'
client = Vectali::Client.new(ENV.fetch('VECTALI_API_KEY'))
result = client.convert(Pathname('logo.png'))
pdf = client.download(result.conversion_id, 'pdf')
File.binwrite('logo.pdf', pdf)
\`\`\`

Convert accepts Pathname, a filesystem path string, binary String or IO, plus optional filename: and idempotency_key:. Streams stay open. Download/get_vector return a binary String. Optional base_url: and timeout: constructor arguments configure the transport. ApiError retains status and response headers.`,
};
