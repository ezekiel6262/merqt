import { clerkClient } from '@clerk/nextjs/server'

// The address someone has proved is theirs, straight from the sign-in service.
// Never use users.email for this: people can edit that on their own row.
export async function verifiedEmail(clerkId: string): Promise<string | null> {
  const user = await (await clerkClient()).users.getUser(clerkId)
  const primary = user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId)
  return primary?.verification?.status === 'verified' ? primary.emailAddress : null
}
