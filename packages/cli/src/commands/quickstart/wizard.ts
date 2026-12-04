import type { SharedConfigFiles } from "@smithy/types";
import { writeConfig } from "../../config";
import { scanConfigFromCredentialSource } from "../../credentials";
import { promptAddAnotherAccount, promptSaveEnvironment } from "../../prompts";
import type { Account } from "../../accounts";
import { AccountFlags, resolveAccount } from "./account";

/**
 * Resolves an account from the flags and prompts. When no credential flags were given, keeps offering to add another
 * account to the environment, then offers to save the environment in the scan config format. Regions given with
 * --region apply to every account.
 */
export default async function resolveAccounts(
  flags: AccountFlags,
  awsConfig?: SharedConfigFiles,
): Promise<Account[]> {
  const first = await resolveAccount(flags, awsConfig);
  const credentialsFromFlags = Boolean(
    flags.profile || flags.roleToAssume || flags.credentialSource,
  );
  if (credentialsFromFlags) {
    return [first];
  }

  const accounts = [first];
  while (await promptAddAnotherAccount(accounts.length)) {
    accounts.push(await resolveAccount({ regions: flags.regions }, awsConfig));
  }

  const savePath = await promptSaveEnvironment();
  if (savePath != null) {
    writeConfig(
      savePath,
      accounts.map(({ credentialSource, regions }) =>
        scanConfigFromCredentialSource(credentialSource, regions),
      ),
    );
    console.log(`✔ Saved environment to ${savePath}`);
    console.log(`  Reuse it with: infrascan quickstart -c ${savePath}`);
  }
  return accounts;
}
