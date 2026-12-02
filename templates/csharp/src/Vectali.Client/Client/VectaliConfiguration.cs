using System;
using System.Net.Http;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.DependencyInjection;
using Vectali.Client.Model;

namespace Vectali.Client.Client;

public partial class HostConfiguration
{
    partial void OnHostConfigurationCreated()
    {
        // The generated collection converter otherwise serializes CLR enum names
        // rather than the contract's snake_case values. Reuse generated mappings.
        _jsonOptions.Converters.Insert(0, new AvailablePlanConverter());
    }

    partial void OnAddApiHttpClientBuilder(IHttpClientBuilder builder,
        Action<IHttpClientBuilder>? userBuilder, ref bool suppressDefault)
    {
        builder.ConfigureHttpClient(c => c.Timeout = TimeSpan.FromSeconds(260));
        builder.ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false });
        userBuilder?.Invoke(builder);
        suppressDefault = true;
    }
}

internal sealed class AvailablePlanConverter : JsonConverter<BillingSummary.AvailablePlansEnum>
{
    public override BillingSummary.AvailablePlansEnum Read(ref Utf8JsonReader reader,
        Type type, JsonSerializerOptions options) => BillingSummary.AvailablePlansEnumFromString(reader.GetString()!);

    public override void Write(Utf8JsonWriter writer, BillingSummary.AvailablePlansEnum value,
        JsonSerializerOptions options) => writer.WriteStringValue(BillingSummary.AvailablePlansEnumToJsonValue(value));
}
