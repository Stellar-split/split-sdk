import { describe, expect, it } from 'vitest';
import { AccessControl, AclManager } from '../accessControl.js';

describe('permission based access control', () => {
  it('enforces both principal and action rules for a resource', () => {
    const access = new AccessControl();
    access.setPolicy('invoice-1', {
      principals: ['GOWNER'],
      actions: ['read', 'settle'],
    });

    expect(access.isAllowed('read', 'invoice-1', { principal: 'GOWNER' })).toBe(true);
    expect(access.isAllowed('delete', 'invoice-1', { principal: 'GOWNER' })).toBe(false);
    expect(access.isAllowed('read', 'invoice-1', { principal: 'GOTHER' })).toBe(false);
  });

  it('allows unconfigured resources and can replace or remove policies', () => {
    const access = new AccessControl();
    const context = { principal: 'GUSER' };
    expect(access.isAllowed('anything', 'unconfigured', context)).toBe(true);
    access.setPolicy('invoice-2', { principals: ['GOWNER'] });
    access.setPolicy('invoice-2', { principals: ['GUSER'] });
    expect(access.isAllowed('read', 'invoice-2', context)).toBe(true);
    access.removePolicy('invoice-2');
    expect(access.isAllowed('read', 'invoice-2', context)).toBe(true);
  });

  it('manages address roles through grants and revocations', async () => {
    const acl = new AclManager();
    await acl.grant('invoice-3', 'GEDITOR');
    expect(await acl.check('invoice-3', 'GEDITOR')).toBe(true);
    expect(await acl.check('invoice-3', 'GVIEWER')).toBe(false);
    await acl.revoke('invoice-3', 'GEDITOR');
    expect(await acl.check('invoice-3', 'GEDITOR')).toBe(false);
  });
});
