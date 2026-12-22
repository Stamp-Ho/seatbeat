import LoginModal from '@/app/(auth)/LoginModal';
import ShuffleMain from './ShuffleMain';
import { requireAuth } from '@/utils/auth';
import { getShuffleData } from './actions';

export const instant = false;

export default async function RandomizerPage() {
	const { status, profile } = await requireAuth();

	if (status === 'UNAUTHENTICATED') return <LoginModal />;
	if (status === 'FORBIDDEN')
		return <div className="text-center text-red-500">권한이 없습니다.</div>;
	if (!profile) {
		return <div className="text-center text-red-500">권한이 없습니다.</div>;
	}

	let initialData;
	try {
		initialData = await getShuffleData();
	} catch (error) {
		return <p role="alert" className="p-8 text-center text-red-600">{error instanceof Error ? error.message : '추첨 정보를 불러오지 못했습니다.'}</p>;
	}
	return <ShuffleMain role={profile.role} initialData={initialData} />;
}
