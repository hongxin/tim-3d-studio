/**
 * Browser half of Tim 3D Studio.
 *
 * Registers a full Conversation view ("3D Studio") beside Chat. The view gets
 * the current session id and uses the same /tim3d/* routes and StudioService as
 * the agent's tim3d_* tools, so human and model edit one live document.
 */

import React from 'react';
import StudioView from './StudioView.js';
import { en, NS, zh } from './locales.js';

export const inject = ['slots', 'locale'];

export function apply(ctx: any): void {
  ctx.effect(
    () => ctx.locale.register(NS, { zh, en }),
    'tim3d: dictionaries',
  );
  const t = ctx.locale.bind(NS);
  ctx.effect(
    () =>
      ctx.slots.inject('conversation.view', () =>
        ctx.slots.register(
          {
            name: 'conversation.view',
            id: 'tim3d',
            order: 30,
            locale: NS,
            label: () => t('view.tab'),
            inject: (sessionId: string) => ({ sessionId }),
          },
          StudioView,
        ),
      ),
    'tim3d: studio view',
  );
}
