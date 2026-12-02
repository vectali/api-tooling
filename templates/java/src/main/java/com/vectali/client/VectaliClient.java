package com.vectali.client;

import com.vectali.client.api.DefaultApi;
import com.vectali.client.model.*;
import java.io.*;
import java.net.URI;
import java.net.http.*;
import java.nio.file.*;
import java.time.Duration;
import java.util.UUID;

/** Safe defaults around the pinned transport. Streams supplied by callers stay open. */
public final class VectaliClient {
    private final DefaultApi api;
    private final ThreadLocal<Path> downloadFile = new ThreadLocal<>();
    public VectaliClient(String apiKey) { this(apiKey, "https://api.vectali.com"); }
    public VectaliClient(String apiKey, String baseUrl) { this(apiKey, baseUrl, Duration.ofSeconds(260)); }
    public VectaliClient(String apiKey, String baseUrl, Duration timeout) {
        URI origin = URI.create(baseUrl);
        ApiClient transport = new ApiClient();
        transport.setScheme(origin.getScheme()); transport.setHost(origin.getHost());
        transport.setPort(origin.getPort()); transport.setBasePath("");
        transport.setHttpClientBuilder(HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).connectTimeout(timeout));
        transport.setReadTimeout(timeout);
        transport.setRequestInterceptor(b -> {
            if (!b.build().uri().getPath().equals("/health") && apiKey != null && !apiKey.isEmpty())
                b.header("Authorization", "Bearer " + apiKey);
        });
        api = new DefaultApi(transport) {
            // Own download files even if copying fails; never use server filenames as paths.
            @Override public File downloadFileFromResponse(HttpResponse<InputStream> response, InputStream body) throws ApiException {
                Path file = null;
                try {
                    file = Files.createTempFile("vectali-download-", ".bin");
                    downloadFile.set(file);
                    Files.copy(body, file, StandardCopyOption.REPLACE_EXISTING);
                    return file.toFile();
                } catch (IOException | RuntimeException e) {
                    if (file != null) try { Files.deleteIfExists(file); } catch (IOException cleanup) { e.addSuppressed(cleanup); }
                    throw new ApiException(e);
                }
            }
        };
    }
    public Health200Response health() throws ApiException { return api.health(); }
    public BillingSummary getAllowance() throws ApiException { return api.getAllowance(); }
    public Conversion convert(Path image) throws ApiException { return convert(image, UUID.randomUUID().toString()); }
    public Conversion convert(Path image, String idempotencyKey) throws ApiException { return api.convertImage(image.toFile(), idempotencyKey); }
    public Conversion convert(byte[] image) throws ApiException, IOException { return convert(image, "image.png", UUID.randomUUID().toString()); }
    public Conversion convert(byte[] image, String filename, String idempotencyKey) throws ApiException, IOException {
        return convert(new ByteArrayInputStream(image), filename, idempotencyKey);
    }
    public Conversion convert(InputStream image) throws ApiException, IOException { return convert(image, "image.png", UUID.randomUUID().toString()); }
    public Conversion convert(InputStream image, String filename, String idempotencyKey) throws ApiException, IOException {
        Path name = Path.of(filename).getFileName();
        if (name == null || name.toString().isEmpty() || name.toString().equals(".") || name.toString().equals(".."))
            throw new IllegalArgumentException("Invalid filename");
        Path directory = Files.createTempDirectory("vectali-upload-");
        Path file = directory.resolve(name);
        try {
            Files.copy(image, file, StandardCopyOption.REPLACE_EXISTING);
            return convert(file, idempotencyKey);
        } finally {
            try { Files.deleteIfExists(file); } finally { Files.delete(directory); }
        }
    }
    public byte[] download(UUID conversionId, String format) throws ApiException, IOException {
        try {
            File file = api.getVector(conversionId, format);
            if (file == null) throw new IOException("Empty vector response");
            return Files.readAllBytes(file.toPath());
        } finally {
            // Also covers exceptions raised by the generated response stream's close().
            Path file = downloadFile.get();
            downloadFile.remove();
            if (file != null) Files.deleteIfExists(file);
        }
    }
    public byte[] getVector(UUID conversionId, String format) throws ApiException, IOException { return download(conversionId, format); }
    public Conversion convertImage(Path image) throws ApiException { return convert(image); }
}
