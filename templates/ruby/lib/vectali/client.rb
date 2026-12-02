require 'pathname'
require 'securerandom'
require 'tmpdir'

module Vectali
  # Safe defaults around the generated transport. Borrowed streams stay open.
  class Client
    def initialize(api_key = nil, base_url: 'https://api.vectali.com', timeout: 260)
      origin = URI(base_url)
      config = Configuration.new
      config.scheme = origin.scheme; config.host = origin.authority; config.base_path = ''; config.server_index = nil
      config.ignore_operation_servers = true
      config.access_token = api_key
      config.timeout = timeout
      config.return_binary_data = true
      # Faraday defaults have no redirect, cookie, or retry middleware.
      @api = DefaultApi.new(ApiClient.new(config))
    end

    def health = @api.health
    def get_allowance = @api.get_allowance

    # Accept a Pathname, filesystem path, binary String, or IO.
    def convert(image, filename: nil, idempotency_key: nil)
      key = idempotency_key || SecureRandom.uuid
      if image.is_a?(Pathname) || (image.is_a?(String) && !image.include?("\0") && image.bytesize < 4096 && File.file?(image))
        return File.open(image, 'rb') { |file| @api.convert_image(file, idempotency_key: key) } unless filename
        image = File.binread(image)
      end
      filename ||= File.basename(image.path) if image.respond_to?(:path)
      data = image.respond_to?(:read) ? image.read : image
      raise ArgumentError, 'Supply image bytes, a path or a binary stream' unless data.is_a?(String)
      Dir.mktmpdir('vectali-upload-') do |directory|
        name = File.basename(filename || 'image.png')
        raise ArgumentError, 'Invalid filename' if ['', '.', '..'].include?(name)
        path = File.join(directory, name)
        File.binwrite(path, data)
        File.open(path, 'rb') { |file| @api.convert_image(file, idempotency_key: key) }
      end
    end
    alias convert_image convert

    def download(conversion_id, format = 'svg')
      # return_binary_data bypasses the generated Tempfile deserializer entirely.
      @api.get_vector(conversion_id, format).b
    end
    alias get_vector download
  end
end
