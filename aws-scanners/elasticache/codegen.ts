import generateScanner from "@infrascan/aws-codegen";
import ElastiCacheScanner from "./config";

generateScanner(ElastiCacheScanner, {
  overwrite: true,
  basePath: "./src",
}).then(() => console.log("Complete"));
