// Publishes each project's re-encoded README logo at /project-logos/<entry-id>.webp (see src/lib/project-logos.ts).
import type { APIRoute, GetStaticPaths } from 'astro';
import { fetchAllLogos } from '../../lib/project-logos';
import { getProjects } from '../../lib/projects';

export const getStaticPaths = (async () => {
  const logos = await fetchAllLogos(await getProjects());
  return [...logos.values()].map((logo) => ({ params: { file: logo.file }, props: { webp: logo.webp } }));
}) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) =>
  new Response(props.webp as Uint8Array<ArrayBuffer>, { headers: { 'Content-Type': 'image/webp' } });
