using System;
using System.Collections.Generic;
using System.IO;
using System.Threading;
using System.Threading.Tasks;

namespace Vectali.Client;

/// <summary>Vectali API with safe defaults and in-memory downloads. Dispose after use.</summary>
public sealed class VectaliClient : IDisposable
{
    private readonly Client _api;
    private readonly Client _publicApi;

    public VectaliClient(string apiKey, string baseUrl = "https://api.vectali.com", TimeSpan? timeout = null)
    {
        _api = CreateClient(apiKey);
        // Forge's C# transport applies its bearer token to every operation.
        _publicApi = CreateClient(null);

        Client CreateClient(string? token) => new(new ClientOptions
        {
            BaseUrl = baseUrl,
            Timeout = timeout ?? TimeSpan.FromSeconds(260),
            BearerToken = token,
            DefaultHeaders = new Dictionary<string, string> { ["User-Agent"] = $"vectali-dotnet/{Version.Sdk}" },
        });
    }

    /// <summary>Check public service health without sending bearer authentication.</summary>
    public Task<HealthResponse200Body> HealthAsync(CancellationToken cancellationToken = default) =>
        RequestAsync(() => _publicApi.HealthAsync(cancellationToken: cancellationToken));

    public Task<BillingSummary> GetAllowanceAsync(CancellationToken cancellationToken = default) =>
        RequestAsync(() => _api.GetAllowanceAsync(cancellationToken: cancellationToken));

    public async Task<Conversion> ConvertAsync(string path, string? idempotencyKey = null, CancellationToken cancellationToken = default, string? removeBackground = null, string? enhance = null, string? palette = null, string? geometricSnap = null, bool? store = null, bool? removeCheckerboard = null, string? geometrySnap = null)
    {
        using var stream = File.OpenRead(path);
        return await ConvertAsync(stream, Path.GetFileName(path), idempotencyKey: idempotencyKey, cancellationToken: cancellationToken, removeBackground: removeBackground, enhance: enhance, palette: palette, geometricSnap: geometricSnap, store: store, removeCheckerboard: removeCheckerboard, geometrySnap: geometrySnap).ConfigureAwait(false);
    }

    public Task<Conversion> ConvertAsync(byte[] image, string filename = "image.png", string contentType = "application/octet-stream", string? idempotencyKey = null, CancellationToken cancellationToken = default, string? removeBackground = null, string? enhance = null, string? palette = null, string? geometricSnap = null, bool? store = null, bool? removeCheckerboard = null, string? geometrySnap = null) =>
        ConvertAsync(new FileUpload(image, filename, contentType), idempotencyKey, cancellationToken, removeBackground, enhance, palette, geometricSnap, store, removeCheckerboard, geometrySnap);

    /// <summary>The caller retains ownership of the supplied stream.</summary>
    public Task<Conversion> ConvertAsync(Stream image, string filename = "image.png", string contentType = "application/octet-stream", string? idempotencyKey = null, CancellationToken cancellationToken = default, string? removeBackground = null, string? enhance = null, string? palette = null, string? geometricSnap = null, bool? store = null, bool? removeCheckerboard = null, string? geometrySnap = null) =>
        ConvertAsync(new FileUpload(image, filename, contentType), idempotencyKey, cancellationToken, removeBackground, enhance, palette, geometricSnap, store, removeCheckerboard, geometrySnap);

    private Task<Conversion> ConvertAsync(FileUpload image, string? idempotencyKey, CancellationToken cancellationToken, string? removeBackground = null, string? enhance = null, string? palette = null, string? geometricSnap = null, bool? store = null, bool? removeCheckerboard = null, string? geometrySnap = null) =>
        RequestAsync(() => _api.ConvertImageAsync(new ConvertImageRequest
        {
            Body = new ConvertImageRequestBody {
                Image = image,
                RemoveBackground = removeBackground is null ? null : new ConvertImageRequestBodyRemoveBackground(removeBackground),
                Enhance = enhance is null ? null : new ConvertImageRequestBodyEnhance(enhance),
                Palette = palette,
                GeometricSnap = geometricSnap is null ? null : new ConvertImageRequestBodyGeometricSnap(geometricSnap),
                GeometrySnap = geometrySnap is null ? null : new ConvertImageRequestBodyGeometrySnap(geometrySnap),
                RemoveCheckerboard = removeCheckerboard is null ? null : new ConvertImageRequestBodyRemoveCheckerboard(removeCheckerboard.Value.ToString().ToLowerInvariant()),
                Store = store is null ? null : new ConvertImageRequestBodyStore(store.Value.ToString().ToLowerInvariant()),
            },
            IdempotencyKey = idempotencyKey ?? Guid.NewGuid().ToString(),
        }, cancellationToken));

    public async Task<byte[]> DownloadAsync(Guid conversionId, string format = "svg", CancellationToken cancellationToken = default)
    {
        var response = await RequestAsync(() => _api.GetVectorAsync(new GetVectorRequest
        {
            ConversionId = conversionId,
            Format = new GetVectorRequestFormat(format),
        }, cancellationToken)).ConfigureAwait(false);
        return response.Data;
    }

    public Task<byte[]> GetVectorAsync(Guid conversionId, string format = "svg", CancellationToken cancellationToken = default) =>
        DownloadAsync(conversionId, format, cancellationToken);

    private static async Task<T> RequestAsync<T>(Func<Task<T>> request)
    {
        try
        {
            return await request().ConfigureAwait(false);
        }
        catch (ApiException error)
        {
            throw new VectaliException(error);
        }
    }

    public void Dispose()
    {
        _api.Dispose();
        _publicApi.Dispose();
    }
}

/// <summary>HTTP failure with response headers and the original response body.</summary>
public sealed class VectaliException : ApiException
{
    internal VectaliException(ApiException error)
        : base(new Payload(error.StatusCode, error.Body, null, null, error.Headers)) { }
}
