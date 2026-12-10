import dns from 'dns';
import mongoose from 'mongoose';
import { env } from './env.js';

export const connectDB = async () => {
  if (!env.mongodbUri) {
    throw new Error('MONGODB_URI is not configured in .env');
  }

  try {
    mongoose.set('strictQuery', true);
    const conn = await mongoose.connect(env.mongodbUri, {
      serverSelectionTimeoutMS: 8000,
    });
    console.log(`[MongoDB] Connected: ${conn.connection.host}`);
    return conn;
  } catch (error) {
    const isSrvDnsError =
      env.mongodbUri.startsWith('mongodb+srv://') &&
      /querySrv|ECONNREFUSED|ESERVFAIL|ETIMEOUT/i.test(error.message || '');

    if (isSrvDnsError) {
      try {
        dns.setServers(['8.8.8.8', '1.1.1.1']);
        const conn = await mongoose.connect(env.mongodbUri, {
          serverSelectionTimeoutMS: 10000,
        });
        console.log(`[MongoDB] Connected (via fallback DNS): ${conn.connection.host}`);
        return conn;
      } catch (retryError) {
        console.error(`[MongoDB] Connection failed: ${retryError.message}`);
        throw retryError;
      }
    }

    console.error(`[MongoDB] Connection failed: ${error.message}`);
    throw error;
  }
};
