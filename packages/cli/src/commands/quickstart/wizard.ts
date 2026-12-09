import type { SharedConfigFiles } from "@smithy/types";
import { promptAddAnotherAccount } from "../../prompts";
import { Account, AccountFlags, resolveAccount } from "./account";
import { hasCredentialFlags } from "./environment";

/**
 * Resolves an account from the flags and prompts. When no credential flags were given, keeps offering to add another
 * account to the environment. Regions given with --region apply to every account.
 */
export default async function resolveAccounts(
  flags: AccountFlags,
  awsConfig?: SharedConfigFiles,
): Promise<Account[]> {
  const first = await resolveAccount(flags, awsConfig);
  const credentialsGiven = hasCredentialFlags(flags);
  if (credentialsGiven) {
    return [first];
  }

  const accounts = [first];
  while (await promptAddAnotherAccount(accounts.length)) {
    accounts.push(await resolveAccount({ regions: flags.regions }, awsConfig));
  }

  return accounts;
}
