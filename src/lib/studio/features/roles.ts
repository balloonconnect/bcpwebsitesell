export type Role = "owner" | "editor" | "frontdesk";
export type Permission = "orders.view" | "orders.edit" | "payments.approve" | "gallery.manage" | "finance.view" | "settings.edit" | "staff.manage" | "backup.restore";

const MATRIX: Record<Role, Permission[]> = {
  owner: ["orders.view", "orders.edit", "payments.approve", "gallery.manage", "finance.view", "settings.edit", "staff.manage", "backup.restore"],
  editor: ["orders.view", "gallery.manage"],
  frontdesk: ["orders.view", "orders.edit", "payments.approve"],
};

export const ROLES: Role[] = ["owner", "editor", "frontdesk"];
export const ROLE_LABEL: Record<Role, string> = { owner: "Owner", editor: "Editor", frontdesk: "Front desk" };
export const allowed = (role: Role | undefined, p: Permission) => !!role && MATRIX[role].includes(p);
export const permissionsOf = (role: Role) => [...MATRIX[role]];

/** A studio must always keep at least one owner. */
export function canRemoveMember(members: { email: string; role: Role }[], email: string): boolean {
  const target = members.find((m) => m.email === email);
  if (!target) return false;
  return target.role !== "owner" || members.filter((m) => m.role === "owner").length > 1;
}
