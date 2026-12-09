import type { AccountConfig } from "../../config";

/** Lays out rows as columns separated by two spaces, the first row being the header. */
export function table(rows: string[][]): string {
  const widths = rows[0].map((_, column) =>
    Math.max(...rows.map((row) => row[column].length)),
  );
  return rows
    .map((row) =>
      row
        .map((cell, column) =>
          column === row.length - 1 ? cell : cell.padEnd(widths[column]),
        )
        .join("  "),
    )
    .join("\n");
}

/** Where an account's credentials come from, as environment.json configures them. */
export function credentialsOf(account: AccountConfig): string {
  if (account.profile != null) return `profile ${account.profile}`;
  if (account.roleToAssume != null) return `role ${account.roleToAssume}`;
  if (account.credentialSource === "env") return "environment variables";
  return "default credential provider chain";
}

/** The regions scanned in an account. */
export function regionsOf(account: AccountConfig): string {
  if (account.regions != null && account.regions.length > 0) {
    return account.regions.join(", ");
  }
  return account.defaultRegion != null
    ? `${account.defaultRegion} (default region)`
    : "the default region";
}

export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}
