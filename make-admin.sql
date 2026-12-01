-- اجعل حسابك مديراً (شغّله مرة واحدة بعد إنشاء حسابك من الموقع)
-- غيّر البريد الإلكتروني إلى بريدك قبل الضغط على Run
insert into public.admins (user_id)
select id from auth.users where email = 'ضع-بريدك-هنا@example.com'
on conflict do nothing;
