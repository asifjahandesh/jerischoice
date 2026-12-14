import { Env } from '../../_shared';
import { handleCallback } from './_gateway';

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  return handleCallback(context, 'success');
}
