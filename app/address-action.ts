"use server";

import { checkPageAddress, type AddressCheck } from "./lib/page-address";

export async function validateAddress(value: FormDataEntryValue | null): Promise<AddressCheck> {
  return checkPageAddress(typeof value === "string" ? value : "");
}
