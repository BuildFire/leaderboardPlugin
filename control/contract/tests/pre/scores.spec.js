// scores: the leaderboard's boards (today, this week, this month, overall) and the scores people hold on them.
const call = (operation, parameters) => new Promise((resolve, reject) => contract.invoke(operation, parameters,
  (error, result) => (error ? reject(error) : resolve(result))));
const me = () => contract.user._id;
// Calls nothing here answers: the event a score change sends, its analytics and the widget's refresh.
const standIns = () => {
  spyOn(buildfire.services.contract.events, 'send').and.callFake((eventName, data, callback) => callback && callback(null, []));
  spyOn(buildfire.analytics, 'trackAction');
  spyOn(buildfire.messaging, 'sendMessageToWidget');
};

contract.describe('listScores', () => {
  beforeEach(standIns);

  it('shows the overall board', async () => {
    await call('updateUserScore', { userId: [me()], score: 5 });
    expect(await call('listScores', {})).toEqual(jasmine.objectContaining({
      scores: jasmine.arrayContaining([jasmine.objectContaining({ userId: me() })]),
    }));
  }, 120000);

  it("shows one person's place on today's board", async () => {
    await call('updateUserScore', { userId: [me()], score: 3 });
    expect(await call('listScores', { period: 'daily', userId: [me()] })).toEqual(jasmine.objectContaining({
      scores: [jasmine.objectContaining({ userId: me(), rank: jasmine.any(Number), score: jasmine.any(Number) })],
    }));
  }, 120000);
});

contract.describe('updateUserScore', () => {
  beforeEach(standIns);

  it("adds points to a person's score", async () => {
    expect(await call('updateUserScore', { userId: [me()], score: 10 })).toEqual(jasmine.objectContaining({
      userId: me(), dailyScore: jasmine.any(Number), overallScore: jasmine.any(Number),
    }));
  }, 120000);

  it("sets a person's score for today", async () => {
    expect(await call('updateUserScore', { userId: [me()], score: 4, logType: 'edit' })).toEqual(jasmine.objectContaining({
      userId: me(), dailyScore: 4,
    }));
  }, 120000);
});

contract.describe('updateUserScoresAdvanced', () => {
  beforeEach(standIns);

  it('changes several scores at once', async () => {
    expect(await call('updateUserScoresAdvanced', { scores: [{ userId: [me()], score: 2 }] })).toEqual(jasmine.objectContaining({
      scores: [jasmine.objectContaining({ index: 0, id: me() })], succeeded: 1, failed: 0,
    }));
  }, 120000);

  it('changes several scores at once, saying how each changes', async () => {
    expect(await call('updateUserScoresAdvanced', { scores: [{ userId: [me()], score: 6, logType: 'add' }] })).toEqual(jasmine.objectContaining({
      succeeded: 1,
    }));
  }, 120000);
});

contract.describe('resetLeaderboard', () => {
  beforeEach(standIns);

  it('clears every board', async () => {
    await call('updateUserScore', { userId: [me()], score: 8 });
    expect(await call('resetLeaderboard', {})).toEqual(jasmine.objectContaining({ cleared: jasmine.any(Array) }));
  }, 120000);
});
