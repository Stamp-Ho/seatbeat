This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

프로젝트 설정과 최초 관리자 생성은 [Supabase 초기 설정](docs/Supabase%20초기%20설정.md)을 참고하세요.

운영 인계와 기능별 사용법은 [관리자 사용 가이드](docs/관리자%20사용%20가이드.md)에 정리되어 있습니다. 최고 관리자·교사·반장은 메인 헤더의 ‘사용 가이드’에서 같은 내용을 읽을 수 있습니다.

가이드 수정 원본은 `app/guide/content.ts`입니다. 수정 후 Node.js 22.18 이상에서 `node scripts/export-guide.mjs`를 실행하면 Markdown 문서에도 반영됩니다.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
