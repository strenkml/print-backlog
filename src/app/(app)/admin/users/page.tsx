import { UsersPanel } from "@/components/admin/users-panel";
import { listUsers } from "@/server/services/users";
import { requireActor } from "@/server/session";

export default async function UsersPage() {
  const actor = await requireActor();
  return <UsersPanel users={await listUsers(actor)} currentUserId={actor.id} />;
}
