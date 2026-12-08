import { listPendingInvitations } from "@acknowleg/domain/invitations";
import { listMembers } from "@acknowleg/domain/members";
import { can } from "@acknowleg/tenancy";
import type { Metadata } from "next";
import { changeMemberRoleAction, removeMemberAction } from "@/modules/members/actions";
import { InviteForm } from "@/modules/members/components/invite-form";
import { MemberRowActions } from "@/modules/members/components/member-row-actions";
import { PendingInvitations } from "@/modules/members/components/pending-invitations";
import { createInvitationAction, revokeInvitationAction } from "@/modules/members/invitation-actions";
import { requireTenant } from "@/server/tenant";
import { PageHeader } from "@/shared/components/page-header";
import { Badge } from "@/shared/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage({ params }: PageProps<"/o/[orgSlug]/settings/team">) {
  const { orgSlug } = await params;
  const ctx = await requireTenant(orgSlug);
  const [members, invitations] = await Promise.all([listMembers(ctx), listPendingInvitations(ctx)]);
  const canManage = can(ctx, "member:manage");

  return (
    <>
      <PageHeader title="Team" description="People with access to this organization and their roles." />
      {canManage ? (
        <InviteForm action={createInvitationAction.bind(null, orgSlug)} canInviteOwners={ctx.role === "owner"} />
      ) : null}
      <PendingInvitations
        invitations={invitations}
        revokeAction={canManage ? (id) => revokeInvitationAction.bind(null, orgSlug, id) : null}
      />
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Role</TableHead>
              {canManage ? <TableHead className="text-right">Actions</TableHead> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.map((member) => {
              const isSelf = member.userId === ctx.userId;
              return (
                <TableRow key={member.id}>
                  <TableCell className="font-medium">
                    {member.user.name} {isSelf ? <span className="text-muted-foreground">(you)</span> : null}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{member.user.email}</TableCell>
                  <TableCell>
                    <Badge variant="secondary">{member.role}</Badge>
                  </TableCell>
                  {canManage ? (
                    <TableCell>
                      {isSelf ? null : (
                        <MemberRowActions
                          role={member.role}
                          changeRole={changeMemberRoleAction.bind(null, orgSlug, member.id)}
                          remove={removeMemberAction.bind(null, orgSlug, member.id)}
                        />
                      )}
                    </TableCell>
                  ) : null}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <p className="text-sm text-muted-foreground">
        Invitation links expire after 7 days and work once, for the invited email address only. Email delivery is not
        connected yet: share the link yourself.
      </p>
    </>
  );
}
