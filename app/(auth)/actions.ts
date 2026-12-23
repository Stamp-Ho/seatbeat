// app/(auth)/actions.ts
'use server';

import { createClient } from '@/utils/supabase/server';
import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/utils/supabase/admin';

export async function getUsers() {
	const supabase = await createClient();
	const { data: users, error } = await supabase
		.from('users')
		.select('id, username');
	if (error) {
		throw new Error(`Failed to fetch users: ${error.message}`);
	}
	return users.sort((a, b) => a.username.localeCompare(b.username));
}

export async function loginWithName(formData: FormData) {
	const nameValue = formData.get('ssafy12banName');
	const passwordValue = formData.get('password');
	const name = typeof nameValue === 'string' ? nameValue.trim() : '';
	const password = typeof passwordValue === 'string' ? passwordValue : '';

	if (!name || !password) {
		return { error: '이름과 비밀번호를 모두 입력해 주세요.' };
	}

	const supabase = await createClient();
	// Names may change after registration; Auth keeps the original login email.
	// Keep this lookup server-side and return the same error for unknown names.
	const admin = createAdminClient();
	const { data: account, error: accountError } = await admin
		.from('users')
		.select('email, auth_user_id')
		.eq('username', name)
		.maybeSingle();
	if (accountError) {
		console.error('Failed to resolve login account:', accountError.code);
		return { error: '계정을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.' };
	}
	if (!account?.email || !account.auth_user_id) {
		return { error: '이름 또는 비밀번호를 확인해 주세요.' };
	}
	const { error: signInError } = await supabase.auth.signInWithPassword({
		email: account.email,
		password,
	});
	if (signInError) {
		return { error: '이름 또는 비밀번호를 확인해 주세요.' };
	}

	const {
		data: { user },
		error: userError,
	} = await supabase.auth.getUser();
	if (userError || !user || user.id !== account.auth_user_id) {
		const { error: signOutError } = await supabase.auth.signOut();
		if (signOutError) {
			throw new Error(`Failed to clear invalid session: ${signOutError.message}`);
		}
		if (userError) {
			throw new Error(`Failed to validate signed-in user: ${userError.message}`);
		}
		return { error: '계정을 확인할 수 없습니다.' };
	}

	const { data: profiles, error: profileError } =
		await supabase.rpc('current_profile');
	const profile = profiles?.[0];

	if (profileError || !profile || profile.status !== 'ACTIVE') {
		const { error: signOutError } = await supabase.auth.signOut();
		if (signOutError) {
			throw new Error(`Failed to clear unauthorized session: ${signOutError.message}`);
		}
		if (profileError) {
			console.error('Failed to validate user profile after sign-in:', profileError);
		}
		return { error: '활성 사용자 계정을 확인할 수 없습니다.' };
	}

	revalidatePath('/', 'layout');
	return { success: true };
}
// 로그아웃 Action
export async function logout() {
	const supabase = await createClient();
	await supabase.auth.signOut();
	revalidatePath('/', 'layout');
}
