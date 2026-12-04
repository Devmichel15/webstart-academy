interface ClaimResult {
  data: boolean | null;
  error: { message: string } | null;
}

export async function dispatchWithClaim(
  claim: () => PromiseLike<ClaimResult>,
  dispatch: () => Promise<void>,
) {
  const { data, error } = await claim();
  if (error) {
    throw new Error(`notification_delivery_claim_failed: ${error.message}`);
  }
  if (!data) return false;

  await dispatch();
  return true;
}
