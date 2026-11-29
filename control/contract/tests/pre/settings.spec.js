// settings: how people earn points and which rank changes send notifications, one record the owner edits.
const call = (operation, parameters) => new Promise((resolve, reject) => contract.invoke(operation, parameters,
  (error, result) => (error ? reject(error) : resolve(result))));
const questionnaire = {
  title: 'Pre questionnaire', action: 'linkToApp', instanceId: 'pre-questionnaire-instance', iconUrl: 'https://example.com/pre-questionnaire.png',
};

contract.describe('getSettings', () => {
  it('shows the settings', async () => {
    spyOn(buildfire.messaging, 'sendMessageToWidget');
    await call('updateSettings', { userEarnPoints: 'HONOR_SYSTEM' });
    expect(await call('getSettings', {})).toEqual(jasmine.objectContaining({
      userEarnPoints: 'HONOR_SYSTEM', notificationsFrequency: jasmine.any(Array), features: jasmine.any(Array),
    }));
  });
});

contract.describe('updateSettings', () => {
  beforeEach(() => spyOn(buildfire.messaging, 'sendMessageToWidget'));

  it('turns on the daily rank change notification', async () => {
    expect(await call('updateSettings', { notifyOnDailyChange: true })).toEqual(jasmine.objectContaining({
      notificationsFrequency: jasmine.any(Array),
    }));
  });

  it('changes every setting', async () => {
    expect(await call('updateSettings', {
      notifyOnDailyChange: true,
      notifyOnWeeklyChange: true,
      notifyOnMonthlyChange: false,
      notifyOnOverallChange: true,
      userEarnPoints: 'SCORE_FROM_FREE_TEXT_QUESTIONNAIRE',
      calculateLoyaltyPoints: true,
      features: [questionnaire],
    })).toEqual(jasmine.objectContaining({
      userEarnPoints: 'SCORE_FROM_FREE_TEXT_QUESTIONNAIRE',
      calculateLoyaltyPoints: true,
      features: [jasmine.objectContaining(questionnaire)],
    }));
  });
});
