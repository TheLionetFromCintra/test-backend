import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

import { env } from './config/env.js';

const credentials = { accessKeyId: env.s3AccessKey, secretAccessKey: env.s3SecretKey };

const client = new S3Client({
  endpoint: env.s3Endpoint,
  region: 'us-east-1',
  credentials,
  forcePathStyle: true,
});

// Ссылку подписываем публичным адресом: внутри сети это minio:9000, а открывать её браузеру.
const publicClient = new S3Client({
  endpoint: env.s3PublicEndpoint,
  region: 'us-east-1',
  credentials,
  forcePathStyle: true,
  // Иначе SDK подмешивает в ссылку параметры контрольных сумм, которые тут не нужны.
  requestChecksumCalculation: 'WHEN_REQUIRED',
  responseChecksumValidation: 'WHEN_REQUIRED',
});

export const putObject = async (key: string, body: Buffer, contentType: string): Promise<void> => {
  await client.send(
    new PutObjectCommand({ Bucket: env.s3Bucket, Key: key, Body: body, ContentType: contentType }),
  );
};

export const deleteObject = async (key: string): Promise<void> => {
  await client.send(new DeleteObjectCommand({ Bucket: env.s3Bucket, Key: key }));
};

export const signedUrl = async (key: string): Promise<string> =>
  getSignedUrl(publicClient, new GetObjectCommand({ Bucket: env.s3Bucket, Key: key }), {
    expiresIn: env.photoUrlTtlSeconds,
  });
