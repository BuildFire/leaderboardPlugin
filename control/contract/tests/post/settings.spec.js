// settings: how people earn points and which rank changes send notifications, one record the owner edits.
const call = (operation, parameters) => new Promise((resolve, reject) => contract.invoke(operation, parameters,
  (error, result) => (error ? reject(error) : resolve(result))));
const reason = (error) => String((error && error.message) || error);
// How a call was refused: its code (ContractOperationInvokeError.CODES) and its reason; fails the spec when the call succeeds.
const refusal = (promise) => promise.then(() => { fail('expected the call to be refused'); return {}; },
  (error) => ({ code: (error && error.code) || 'unknown', reason: reason(error) }));
// What a refusal is expected to be: its code, and a reason naming the text given.
const refused = (code, text) => ({ code, reason: jasmine.stringContaining(text) });
const unique = (label) => `Post ${label} (${contract.host}) ${Date.now()}`;

const EARN_POINTS = ['HONOR_SYSTEM', 'SCORE_FROM_FREE_TEXT_QUESTIONNAIRE'];
const TOGGLES = ['notifyOnDailyChange', 'notifyOnWeeklyChange', 'notifyOnMonthlyChange', 'notifyOnOverallChange'];
const questionnaire = (label) => ({
  title: unique(label),
  action: 'linkToApp',
  instanceId: unique(`${label} instance`).replace(/\s+/g, '-'),
  iconUrl: 'https://example.com/questionnaire.png',
});
// Every setting the description promises, of its type, whatever was saved before.
const anySettings = jasmine.objectContaining({
  notificationsFrequency: jasmine.any(Array),
  userEarnPoints: jasmine.any(String),
  calculateLoyaltyPoints: jasmine.any(Boolean),
  features: jasmine.any(Array),
});

// controlBackground only: settings belong to the app owner.
contract.describe('getSettings', () => {
  it('shows every setting', async () => {
    const settings = await call('getSettings', {});
    expect(settings).toEqual(anySettings);
    expect(EARN_POINTS).toContain(settings.userEarnPoints);
    settings.features.forEach((feature, index) => {
      expect(feature).toEqual(jasmine.objectContaining({ title: jasmine.any(String), instanceId: jasmine.any(String), order: index }));
    });
  });

  it('shows what was last saved', async () => {
    spyOn(buildfire.messaging, 'sendMessageToWidget');
    const feature = questionnaire('shown questionnaire');
    const saved = await call('updateSettings', { userEarnPoints: 'SCORE_FROM_FREE_TEXT_QUESTIONNAIRE', calculateLoyaltyPoints: true, features: [feature] });
    expect(await call('getSettings', {})).toEqual(saved);
    expect(saved).toEqual(jasmine.objectContaining({
      userEarnPoints: 'SCORE_FROM_FREE_TEXT_QUESTIONNAIRE',
      calculateLoyaltyPoints: true,
      features: [jasmine.objectContaining({ ...feature, order: 0 })],
    }));
  });

  it('changes nothing', async () => {
    const first = await call('getSettings', {});
    expect(await call('getSettings', {})).toEqual(first);
  });
});

// controlBackground only: app users must not change the owner's configuration.
contract.describe('updateSettings', () => {
  // Nothing here answers the widget's refresh message: a spy stands in for it.
  beforeEach(() => spyOn(buildfire.messaging, 'sendMessageToWidget'));

  it('changes only the settings it is given, and returns them all', async () => {
    await call('updateSettings', { userEarnPoints: 'HONOR_SYSTEM', calculateLoyaltyPoints: false });
    const result = await call('updateSettings', { calculateLoyaltyPoints: true });
    expect(result).toEqual(anySettings);
    expect(result).toEqual(jasmine.objectContaining({ userEarnPoints: 'HONOR_SYSTEM', calculateLoyaltyPoints: true }));
    expect(await call('getSettings', {})).toEqual(result);
  });

  it('sets how people earn points', async () => {
    expect((await call('updateSettings', { userEarnPoints: 'SCORE_FROM_FREE_TEXT_QUESTIONNAIRE' })).userEarnPoints).toBe('SCORE_FROM_FREE_TEXT_QUESTIONNAIRE');
    expect((await call('updateSettings', { userEarnPoints: 'HONOR_SYSTEM' })).userEarnPoints).toBe('HONOR_SYSTEM');
    expect((await call('getSettings', {})).userEarnPoints).toBe('HONOR_SYSTEM');
  });

  it('turns each rank change notification on and off on its own', async () => {
    const allOn = {};
    TOGGLES.forEach((name) => { allOn[name] = true; });
    const on = (await call('updateSettings', allOn)).notificationsFrequency;
    expect(on.length).toBe(4);
    expect(new Set(on).size).toBe(4);
    expect((await call('updateSettings', allOn)).notificationsFrequency.length).toBe(4);

    const each = [];
    // One toggle at a time, so each one's own effect shows.
    await TOGGLES.reduce((previous, name) => previous.then(async () => {
      const off = (await call('updateSettings', { [name]: false })).notificationsFrequency;
      expect(off.length).toBe(3);
      const removed = on.filter((value) => !off.includes(value));
      expect(removed.length).toBe(1);
      each.push(removed[0]);
      expect((await call('updateSettings', { [name]: true })).notificationsFrequency).toEqual(jasmine.arrayContaining(on));
    }), Promise.resolve());
    expect(new Set(each).size).toBe(4);

    const allOff = {};
    TOGGLES.forEach((name) => { allOff[name] = false; });
    expect((await call('updateSettings', allOff)).notificationsFrequency).toEqual([]);
    expect((await call('getSettings', {})).notificationsFrequency).toEqual([]);
  }, 120000);

  it('replaces the questionnaires, in order, numbering each by its place', async () => {
    const first = [questionnaire('first questionnaire'), questionnaire('second questionnaire')];
    expect((await call('updateSettings', { features: first })).features).toEqual([
      jasmine.objectContaining({ ...first[0], order: 0 }),
      jasmine.objectContaining({ ...first[1], order: 1 }),
    ]);
    const second = [questionnaire('only questionnaire')];
    expect((await call('updateSettings', { features: second })).features).toEqual([jasmine.objectContaining({ ...second[0], order: 0 })]);
    expect((await call('getSettings', {})).features).toEqual([jasmine.objectContaining({ ...second[0], order: 0 })]);
  });

  it('keeps the questionnaires when they are left out', async () => {
    const kept = [questionnaire('kept questionnaire')];
    await call('updateSettings', { features: kept });
    expect((await call('updateSettings', { calculateLoyaltyPoints: false })).features).toEqual([jasmine.objectContaining(kept[0])]);
  });

  it('takes a single questionnaire, as callers sent it before', async () => {
    const one = questionnaire('single questionnaire');
    expect((await call('updateSettings', { features: one })).features).toEqual([jasmine.objectContaining({ ...one, order: 0 })]);
  });

  it('removes every questionnaire with an empty list, and with null', async () => {
    await call('updateSettings', { features: [questionnaire('removed questionnaire')] });
    expect((await call('updateSettings', { features: [] })).features).toEqual([]);
    await call('updateSettings', { features: [questionnaire('removed again')] });
    expect((await call('updateSettings', { features: null })).features).toEqual([]);
    expect((await call('getSettings', {})).features).toEqual([]);
  });

  describe('refuses, and changes nothing', () => {
    let before;
    beforeEach(async () => {
      before = await call('updateSettings', { userEarnPoints: 'HONOR_SYSTEM', features: [questionnaire('unchanged questionnaire')] });
      buildfire.messaging.sendMessageToWidget.calls.reset();
    });
    afterEach(async () => {
      expect(buildfire.messaging.sendMessageToWidget).not.toHaveBeenCalled();
      expect(await call('getSettings', {})).toEqual(before);
    });

    it('a call with no setting in it', async () => {
      expect((await refusal(call('updateSettings', {}))).code).toBe('validation');
    });

    it('a notification choice that is not on or off', async () => {
      expect(await refusal(call('updateSettings', { notifyOnDailyChange: 'yes' }))).toEqual(refused('validation', 'notifyOnDailyChange'));
    });

    it('a way of earning points it does not offer', async () => {
      expect(await refusal(call('updateSettings', { userEarnPoints: 'POINTS_FOR_VISITS' }))).toEqual(refused('validation', 'userEarnPoints'));
    });

    it('a loyalty choice that is not on or off', async () => {
      expect(await refusal(call('updateSettings', { calculateLoyaltyPoints: 1 }))).toEqual(refused('validation', 'calculateLoyaltyPoints'));
    });

    it('a questionnaire that opens nothing', async () => {
      const feature = { title: unique('no instance'), action: 'linkToApp' };
      expect(await refusal(call('updateSettings', { features: [feature] }))).toEqual(refused('validation', 'features'));
    });

    it('questionnaires that are not action items', async () => {
      expect(await refusal(call('updateSettings', { features: ['Quiz'] }))).toEqual(refused('validation', 'features'));
    });

    it('a good setting given with a bad one', async () => {
      expect(await refusal(call('updateSettings', { calculateLoyaltyPoints: true, userEarnPoints: 'POINTS_FOR_VISITS' }))).toEqual(refused('validation', 'userEarnPoints'));
    });
  });
});
