import { SetupFlow } from "@/components/setup/setup-flow";
import { requireActor } from "@/server/session";

export const metadata = { title: "Set up your account" };

export default async function SetupPage() {
  const actor = await requireActor({ allowTemporaryPassword: true });
  // The page re-renders once the password is saved (the action refreshes the session cookie), so the
  // flow keeps its own step and only uses this to pick where to start.
  return (
    <main className="plate-grid flex min-h-screen items-start justify-center bg-zinc-50 p-4 sm:items-center">
      <SetupFlow name={actor.name ?? ""} passwordPending={Boolean(actor.mustChangePassword)} />
    </main>
  );
}
