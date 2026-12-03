import {describe,it,expect} from "vitest";
import {createExportTicket,readExportTicket,googleAuthorizationUrl,googleTaskPayload,googleTasksScope} from "../../src/lib/google-tasks-export";
const input={user:"11111111-1111-4111-8111-111111111111",workspace:"22222222-2222-4222-8222-222222222222",year:"33333333-3333-4333-8333-333333333333",task:"44444444-4444-4444-8444-444444444444",yearNumber:2026,version:2};
describe("Google Tasks personal export",()=>{
 it("signs a short-lived owner, task and version bound request",()=>{
  const {ticket,cookie}=createExportTicket(input,"test-secret",1000);
  expect(readExportTicket(cookie,"test-secret",2000)).toEqual(ticket);
  expect(readExportTicket(cookie,"wrong-secret",2000)).toBeNull();
  expect(readExportTicket(cookie+"x","test-secret",2000)).toBeNull();
  expect(readExportTicket(cookie,"test-secret",601000)).toBeNull();
  expect(ticket.version).toBe(2);
 });
 it("requests only the Tasks scope, online access and PKCE",()=>{
  const {ticket}=createExportTicket(input,"secret",1000);
  const url=googleAuthorizationUrl({clientId:"example",secret:"secret",redirect:new URL("https://example.com/api/integrations/google-tasks/callback")},ticket);
  expect(url.origin).toBe("https://accounts.google.com");
  expect(url.searchParams.get("scope")).toBe(googleTasksScope);
  expect(url.searchParams.get("state")).toBe(ticket.state);
  expect(url.searchParams.get("code_challenge_method")).toBe("S256");
  expect(url.searchParams.get("code_challenge")).not.toBe(ticket.verifier);
  expect(url.searchParams.get("access_type")).toBe("online");
  expect(url.searchParams.has("client_secret")).toBe(false);
 });
 it("only sends title, date and a generic notice, not description, time or school links",()=>{
  const original={title:"개인 할 일",due_date:"2026-12-07",due_time:"15:30",description:"내부 정보",submission_url:"https://example.com/internal"};
  expect(googleTaskPayload(original)).toEqual({title:"개인 할 일",due:"2026-12-07T00:00:00.000Z",notes:"EduPlan에서 직접 내보낸 할 일 (자동 동기화되지 않음)"});
  expect(googleTaskPayload({title:"마감 없음",due_date:null})).not.toHaveProperty("due");
  expect(()=>googleTaskPayload({title:"",due_date:null})).toThrow();
  expect(()=>googleTaskPayload({title:"오류",due_date:"2026-02-31"})).toThrow();
 });
});
