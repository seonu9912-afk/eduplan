"use client";
import { useState, type ReactNode } from "react";
import { Users, UserPlus, Copy } from "lucide-react";
import { ListTable, ListTableSurface, StatusText } from "@/components/ui/workspace-content";
import { PageToolbar, ToolbarGroup } from "@/components/ui/page-toolbar";
import { Button } from "@/components/ui/button";
import {
  Confirm,
  Empty,
  Field,
  InlineNotice,
  SubmitButton,
  useMutation,
} from "@/components/common";
import { Drawer } from "@/components/ui/drawer";
import {
  createInvitation,
  manageMember, transferSchoolOwner,
  revokeInvitation,
} from "@/app/actions";
import { roles } from "@/lib/domain";
import type { Context, Role } from "@/lib/models";
export function Members({ context: c, relatedTools }: { context: Context; relatedTools?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [change, setChange] = useState<{
    userId: string;
    role: Role | null;
    name: string;
  } | null>(null);
  const [revoke, setRevoke] = useState<string | null>(null);
  const m = useMutation();
  const admin = c.role === "admin";
  const hasInvites = c.invitations.length > 0;
  const owner = c.workspace.owner_id===c.userId;
  const [successor,setSuccessor]=useState<Context["members"][number] | null>(null);
  return (
    <>
      <h1 className="ep-screen-reader-title">교직원 계정·권한</h1>
      <InlineNotice mutation={m} />
      <section className="ep-members-section">
        <PageToolbar>
          <ToolbarGroup>
            <h2 className="ep-page-toolbar-title">가입 계정</h2>
            <span className="muted-small">{c.members.length}명</span>
          </ToolbarGroup>
          {admin && c.workspace.kind === "school" && (
            <Button onClick={() => setOpen(true)}>
              <UserPlus />
              가입 초대
            </Button>
          )}
        </PageToolbar>
        {!c.members.length ? (
          <Empty
            icon={<Users />}
            title="가입한 계정이 없습니다."
            description={admin && !hasInvites ? "가입 초대에서 동료에게 전달할 링크를 만들 수 있습니다." : "구성원이 초대를 수락하면 여기에 표시됩니다."}
          />
        ) : (
          <ListTableSurface className="table-scroll">
            <ListTable className="members-table" aria-label="가입 계정 목록">
              <thead>
                <tr>
                  <th>이름</th>
                  <th>이메일</th>
                  <th>명부 연결</th>
                  <th>역할</th>
                  <th>관리</th>
                </tr>
              </thead>
              <tbody>
                {c.members.map((member) => (
                  <tr key={member.user_id}>
                    <td>
                      <span className="member-name">
                        <span className="avatar" aria-hidden="true">
                          {member.display_name.slice(0, 1)}
                        </span>
                        {member.display_name}
                        {member.user_id === c.userId ? (
                          <span className="scope-tag">나</span>
                        ) : null}
                      </span>
                    </td>
                    <td>{member.email || "—"}</td>
                    <td>{c.operations?.directory.find(p=>p.user_id===member.user_id)?.display_name??"명부 미연결"}</td>
                    <td>
                      {admin && member.user_id !== c.workspace.owner_id && (member.role !== "admin" || owner) ? (
                        <select
                          aria-label={`${member.display_name} 역할`}
                          value={member.role}
                          disabled={m.pending}
                          onChange={(e) =>
                            setChange({
                              userId: member.user_id,
                              role: e.target.value as Role,
                              name: member.display_name,
                            })
                          }
                        >
                          {Object.entries(roles).filter(([key])=>key!=="admin"||owner).map(([key, value]) => (
                            <option key={key} value={key}>
                              {value}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="role-badge">
                          {member.user_id===c.workspace.owner_id?"총괄 관리자":roles[member.role as Role]}
                        </span>
                      )}
                    </td>
                    <td>
                      {admin && member.user_id !== c.workspace.owner_id && (member.role !== "admin" || owner) ? (
                        <>
                        {owner && member.role==="admin" && <Button variant="outline" disabled={m.pending}
                          onClick={()=>setSuccessor(member)}>운영권 이양</Button>}
                        <Button
                          variant="ghost"
                          aria-label={member.display_name + " 접근 권한 회수"}
                          onClick={() =>
                            setChange({
                              userId: member.user_id,
                              role: null,
                              name: member.display_name,
                            })
                          }
                        >
                          접근 권한 회수
                        </Button></>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </ListTable>
          </ListTableSurface>
        )}
      </section>
      {admin && (c.members.length > 0 || hasInvites) ? (
        <section className="ep-members-section">
          <PageToolbar>
            <h2 className="ep-page-toolbar-title">발급한 초대</h2>
            <span className="muted-small">최근 30건 · 유효기간 7일</span>
          </PageToolbar>
          {hasInvites ? (
            <ListTableSurface className="table-scroll">
              <ListTable className="members-table" aria-label="발급한 초대 목록">
                <thead>
                  <tr>
                    <th>초대 이메일</th>
                    <th>권한</th>
                    <th>만료일</th>
                    <th>상태</th>
                    <th>관리</th>
                  </tr>
                </thead>
                <tbody>
                  {c.invitations.map((inv) => {
                    const status = inv.accepted_at
                      ? "참여 완료"
                      : inv.revoked_at
                        ? "철회됨"
                        : new Date(inv.expires_at) < new Date()
                          ? "만료"
                          : "초대 중";
                    return (
                      <tr key={inv.id}>
                        <td>{inv.email}</td>
                        <td>{roles[inv.role as Role]}</td>
                        <td>
                          {new Intl.DateTimeFormat("ko-KR", {
                            timeZone: "Asia/Seoul",
                            dateStyle: "medium",
                          }).format(new Date(inv.expires_at))}
                        </td>
                        <td>
                          <StatusText role="presentation" tone={status === "참여 완료" ? "success" : status === "초대 중" ? "progress" : "neutral"}>
                            {status}
                          </StatusText>
                        </td>
                        <td>
                          {status === "초대 중" ? (
                            <Button
                              variant="ghost"
                              aria-label={inv.email + " 초대 철회"}
                              onClick={() => setRevoke(inv.id)}
                            >
                              철회
                            </Button>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </ListTable>
            </ListTableSurface>
          ) : (
            <Empty
              icon={<UserPlus />}
              title="발급한 초대가 없습니다."
              description="이메일을 지정해 초대 링크를 만들고 동료에게 전달해 주세요."
            />
          )}
        </section>
      ) : null}
      {relatedTools && <div className="workspace-related-tools">{relatedTools}</div>}
      <Drawer
        open={open}
        onOpenChange={setOpen}
        size="sm"
        title="학교 구성원 초대"
        description="초대한 이메일로 가입한 사용자만 참여할 수 있습니다."
      >
        <InviteForm context={c} />
      </Drawer>
      <Confirm open={!!successor} onOpenChange={open=>!open&&setSuccessor(null)}
        title="총괄 관리자 권한을 이양할까요?"
        description={`${successor?.display_name} (${successor?.email})님이 즉시 총괄 관리자가 됩니다. 본인은 공동 관리자로 남습니다.`}
        pending={m.pending} onConfirm={()=>m.execute(()=>transferSchoolOwner(c.workspace.id,successor!.user_id),
          ()=>setSuccessor(null),"운영권을 이양했습니다.")}/>
      <Confirm
        open={!!change}
        onOpenChange={(v) => !v && setChange(null)}
        title={
          change?.role
            ? "구성원의 역할을 변경할까요?"
            : "접근 권한을 회수할까요?"
        }
        description={
          change?.role
            ? `${change.name}님의 권한이 ${roles[change.role]}로 변경됩니다.`
            : `${change?.name}님은 이 학교의 자료에 더 이상 접근할 수 없습니다.`
        }
        pending={m.pending}
        onConfirm={() =>
          m.execute(
            () => manageMember(c.workspace.id, change!.userId, change!.role),
            () => setChange(null),
            "구성원 권한이 변경되었습니다.",
          )
        }
      />
      <Confirm
        open={!!revoke}
        onOpenChange={(v) => !v && setRevoke(null)}
        title="초대 링크를 철회할까요?"
        description="이 링크로는 더 이상 학교에 참여할 수 없습니다."
        pending={m.pending}
        onConfirm={() =>
          m.execute(
            () => revokeInvitation(c.workspace.id, revoke!),
            () => setRevoke(null),
            "초대가 철회되었습니다.",
          )
        }
      />
    </>
  );
}
function InviteForm({ context: c }: { context: Context }) {
  const m = useMutation();
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);
  return (
    <form
      className="form-stack"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        m.execute(
          () =>
            createInvitation({
              target: c.workspace.id,
              recipient: f.get("recipient"),
              member_role: "viewer",
            }),
          (data) => {
            setLink(`${window.location.origin}/invite/${data.token}`);
            setCopied(false);
          },
          "초대 링크가 생성되었습니다. 초대받을 분에게 직접 전달해 주세요.",
        );
      }}
    >
      <Field label="초대할 이메일" id="invite-email">
        <input
          id="invite-email"
          name="recipient"
          type="email"
          required
          placeholder="teacher@school.kr"
        />
      </Field>
      <p className="field-hint">
        교사로 참여합니다. 담당 업무는 참여 후 지정할 수 있습니다.
      </p>
      <InlineNotice mutation={m} />
      {link ? (
        <div className="invite-link">
          <label htmlFor="invite-url">초대 링크 (지금 복사해 주세요)</label>
          <input id="invite-url" readOnly value={link} />
          <Button
            type="button"
            variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                setCopied(true);
              } catch {
                m.setNotice({
                  message:
                    "자동 복사에 실패했습니다. 링크를 선택해 복사해 주세요.",
                  error: true,
                });
              }
            }}
          >
            <Copy />
            {copied ? "복사됨" : "링크 복사"}
          </Button>
        </div>
      ) : null}
      <SubmitButton pending={m.pending}>초대 링크 만들기</SubmitButton>
    </form>
  );
}
