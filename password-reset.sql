-- يسمح للمدير بتعيين كلمة مرور جديدة لأي مستخدم من «لوحة المدير»
-- الصقه في: SQL Editor ← New query ← Run (مرة واحدة)

create or replace function public.admin_set_password(target uuid, new_password text)
returns void
language plpgsql
security definer
set search_path = public, extensions, auth
as $$
begin
  if not public.is_admin() then
    raise exception 'not allowed';
  end if;
  if new_password is null or length(new_password) < 6 then
    raise exception 'password too short';
  end if;
  update auth.users
     set encrypted_password = extensions.crypt(new_password, extensions.gen_salt('bf')),
         updated_at = now()
   where id = target;
end
$$;

revoke all on function public.admin_set_password(uuid, text) from public, anon;
grant execute on function public.admin_set_password(uuid, text) to authenticated;
