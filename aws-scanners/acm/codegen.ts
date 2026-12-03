import generateScanner from "@infrascan/aws-codegen";
import ACMScanner from "./config";

generateScanner(ACMScanner, {
  overwrite: true,
  basePath: "./src",
}).then(() => console.log("Complete"));
