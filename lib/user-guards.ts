// Who an admin may delete. Pure logic so the API route and its tests share it:
// never yourself, and never the last administrator (the system must keep one).
export type DeletableUser = { id: string; role: "ADMIN" | "ENGINEER" };

export function deleteUserError(meId: string, target: DeletableUser | null, adminCount: number): string | null {
  if (!target) return "User not found";
  if (target.id === meId) return "You cannot delete your own account";
  if (target.role === "ADMIN" && adminCount <= 1) return "You cannot delete the last administrator";
  return null;
}
