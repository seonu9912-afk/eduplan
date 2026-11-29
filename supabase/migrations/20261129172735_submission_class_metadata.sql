-- Expose only already-authorized submitted class metadata, not private drafts.
do $migration$
declare original text; anchor text:='''subject_name'',v.course_snapshot->''subject_name'',''teacher_name'',v.course_snapshot->''teacher_name'','; replacement text:=anchor||'''submitted_subject_id'',v.course_snapshot->''subject_id'',''submitted_classes'',v.course_snapshot->''classes'',''submitted_visibility'',v.course_snapshot->''visibility'',';
begin
 select pg_get_functiondef('private.list_teaching_submissions(uuid,uuid,uuid)'::regprocedure) into original;
 if original is null or (length(original)-length(replace(original,anchor,'')))/length(anchor)<>1 then raise exception 'Unexpected submission list';end if;
 execute replace(original,anchor,replacement);
end $migration$;
