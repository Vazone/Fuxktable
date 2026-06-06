export interface PutObjectInput {
  key?: string
  filename: string
  mimeType: string
  body: Buffer
}

export interface StoredObject {
  key: string
  size: number
  url: string
  driver: string
}

export interface SignedUrlOptions {
  expiresInSeconds?: number
}

export interface StoragePort {
  putObject(input: PutObjectInput): Promise<StoredObject>
  getObject(key: string): Promise<Buffer>
  getSignedUrl(key: string, options?: SignedUrlOptions): Promise<string>
  deleteObject(key: string): Promise<void>
}
