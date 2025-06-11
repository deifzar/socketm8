import { MongoClient } from "mongodb";

export default async function InitMongoAdapter() {
  try {
    if (
      process.env.MONGODB_URL &&
      process.env.MONGO_DB &&
      process.env.MONGO_COLLECTION
    ) {
      const mongoClient = new MongoClient(process.env.MONGODB_URL);

      await mongoClient.connect();

      // await mongoClient
      //   .db(process.env.MONGO_DB)
      //   .createCollection(process.env.MONGO_COLLECTION, {
      //     capped: true,
      //     size: 1e6,
      //   });

      const mongoCollection = mongoClient
        .db(process.env.MONGO_DB)
        .collection(process.env.MONGO_COLLECTION);
      return mongoCollection;
    }
    // return null;
  } catch (e) {
    console.log(e);
  }
}
