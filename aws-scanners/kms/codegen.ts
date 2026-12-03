import generateScanner from "@infrascan/aws-codegen";
import KMSScanner from "./config";

generateScanner(KMSScanner, {
  overwrite: true,
  basePath: "./src",
}).then(() => console.log("Complete"));
