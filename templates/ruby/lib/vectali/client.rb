# frozen_string_literal: true

require 'pathname'
require 'securerandom'
require_relative 'forge_client'
require_relative 'version'

module Vectali
  # Safe defaults around the generated transport. Borrowed streams stay open.
  class Client
    def initialize(api_key = nil, base_url: 'https://api.vectali.com', timeout: 260)
      options = { base_url: base_url, timeout: timeout, default_headers: { 'User-Agent' => "vectali-ruby/#{VERSION}" } }
      @api = ForgeClient.new(bearer_token: api_key, **options)
      @public_api = ForgeClient.new(**options)
    end

    def health = @public_api.health
    def get_allowance = @api.get_allowance

    # Accept a Pathname, filesystem path, binary String, or IO.
    def convert(image, filename: nil, idempotency_key: nil)
      if image.is_a?(Pathname) || (image.is_a?(String) && !image.include?("\0") && image.bytesize < 4096 && File.file?(image))
        filename ||= File.basename(image)
        image = File.binread(image)
      end
      filename ||= File.basename(image.path) if image.respond_to?(:path)
      upload = FileUpload.new(image, filename: filename || 'image.png')
      @api.convert_image(image: upload, idempotency_key: idempotency_key || SecureRandom.uuid)
    end
    alias convert_image convert

    def download(conversion_id, format = 'svg')
      @api.get_vector(conversion_id: conversion_id, format: format).body
    end
    alias get_vector download
  end
end
