// scores: the leaderboard's boards (today, this week, this month, overall) and the scores people hold on them.
const call = (operation, parameters) => new Promise((resolve, reject) => contract.invoke(operation, parameters,
  (error, result) => (error ? reject(error) : resolve(result))));
const reason = (error) => String((error && error.message) || error);
// How a call was refused: its code (ContractOperationInvokeError.CODES) and its reason; fails the spec when the call succeeds.
const refusal = (promise) => promise.then(() => { fail('expected the call to be refused'); return {}; },
  (error) => ({ code: (error && error.code) || 'unknown', reason: reason(error) }));
// What a refusal is expected to be: its code, and a reason naming the text given.
const refused = (code, text) => ({ code, reason: jasmine.stringContaining(text) });

const PERIODS = ['daily', 'weekly', 'monthly', 'overall'];
// Nobody in the test app has this id or this email.
const NOBODY_ID = '000000000000000000000000';
const nobodyEmail = () => `post.nobody.${contract.host}.${Date.now()}@example.com`;
// A second person, for the batch: the test app has no such user, so its profile lookup is stood in for.
const OTHER = { _id: '6ad6624a418cfa5ac8b30001', email: 'post.someone.else@example.com', displayName: 'Post Someone Else' };
const me = () => contract.user._id;

// One person's place on one board, as the contract's own read finds it; undefined when they are not on it.
const placeOn = async (period, userId) => (await call('listScores', { period, userId: [userId] })).scores[0];
// One person's score on each board, 0 where they are not on it.
const scoresOf = async (userId) => {
  const places = await Promise.all(PERIODS.map((period) => placeOn(period, userId)));
  return {
    daily: (places[0] && places[0].score) || 0,
    weekly: (places[1] && places[1].score) || 0,
    monthly: (places[2] && places[2].score) || 0,
    overall: (places[3] && places[3].score) || 0,
  };
};
// Calls nothing here answers: the event the score change declares, its analytics and the widget's refresh.
const standIns = () => {
  spyOn(buildfire.services.contract.events, 'send').and.callFake((eventName, data, callback) => callback && callback(null, []));
  spyOn(buildfire.analytics, 'trackAction');
  spyOn(buildfire.messaging, 'sendMessageToWidget');
};
// Stands in for the profile of the second person only; every other id reaches the test app's real users.
const withOtherPerson = () => {
  const realGetUserProfile = buildfire.auth.getUserProfile;
  spyOn(buildfire.auth, 'getUserProfile').and.callFake((options, callback) => (options && options.userId === OTHER._id
    ? callback(null, { ...OTHER })
    : realGetUserProfile.call(buildfire.auth, options, callback)));
};

contract.describe('listScores', () => {
  beforeEach(standIns);

  it('shows the overall board when no board is given, best score first', async () => {
    await call('updateUserScore', { userId: [me()], score: 3 });
    const { scores } = await call('listScores', {});
    expect(scores).toEqual(jasmine.any(Array));
    expect(scores).toContain(jasmine.objectContaining({ userId: me() }));
    scores.forEach((entry, index) => {
      expect(entry).toEqual(jasmine.objectContaining({
        rank: index + 1, userId: jasmine.any(String), displayName: jasmine.any(String), score: jasmine.any(Number),
      }));
      if (index) expect(entry.score).toBeLessThanOrEqual(scores[index - 1].score);
    });
    const mine = scores.find((entry) => entry.userId === me());
    expect(mine.score).toBe((await placeOn('overall', me())).score);
    expect(mine.imageUrl).toEqual(jasmine.stringMatching(me()));
    expect(new Date(mine.createdOn).getTime()).not.toBeNaN();
  }, 120000);

  it('shows each board', async () => {
    await call('updateUserScore', { userId: [me()], score: 2 });
    const boards = await Promise.all(PERIODS.map((period) => call('listScores', { period })));
    boards.forEach((board) => {
      expect(board).toEqual(jasmine.objectContaining({ scores: jasmine.any(Array) }));
      expect(board.scores).toContain(jasmine.objectContaining({ userId: me() }));
    });
  }, 120000);

  it('only shows the people named, by their id', async () => {
    await call('updateUserScore', { userId: [me()], score: 1 });
    const { scores } = await call('listScores', { userId: [me()] });
    expect(scores.length).toBe(1);
    expect(scores[0]).toEqual(jasmine.objectContaining({ userId: me(), rank: jasmine.any(Number) }));
  }, 120000);

  it('finds a person by their email', async () => {
    await call('updateUserScore', { userId: [me()], score: 1 });
    const { scores } = await call('listScores', { userId: [contract.user.email] });
    expect(scores).toEqual([jasmine.objectContaining({ userId: me() })]);
  }, 120000);

  it('takes a single person, as callers sent it before', async () => {
    await call('updateUserScore', { userId: [me()], score: 1 });
    expect((await call('listScores', { userId: me() })).scores).toEqual([jasmine.objectContaining({ userId: me() })]);
  }, 120000);

  it('shows nobody for a person not on the board, and everyone for an empty list', async () => {
    await call('updateUserScore', { userId: [me()], score: 1 });
    expect((await call('listScores', { userId: [NOBODY_ID] })).scores).toEqual([]);
    expect((await call('listScores', { userId: [] })).scores).toContain(jasmine.objectContaining({ userId: me() }));
  }, 120000);

  describe('refuses', () => {
    it('a board it does not have', async () => {
      expect(await refusal(call('listScores', { period: 'yearly' }))).toEqual(refused('validation', 'period'));
    });

    it('a person that is not an id or an email', async () => {
      expect(await refusal(call('listScores', { userId: [42] }))).toEqual(refused('validation', 'userId'));
    });

    it('an email nobody has', async () => {
      const email = nobodyEmail();
      expect(await refusal(call('listScores', { userId: [email] }))).toEqual(refused('notFound', email));
    });
  });
});

contract.describe('updateUserScore', () => {
  beforeEach(standIns);

  it("adds points to the person's score on every board, and returns the new scores", async () => {
    const before = await scoresOf(me());
    const result = await call('updateUserScore', { userId: [me()], score: 7 });
    expect(result).toEqual(jasmine.objectContaining({
      userId: me(),
      displayName: jasmine.any(String),
      dailyScore: before.daily + 7,
      weeklyScore: before.weekly + 7,
      monthlyScore: before.monthly + 7,
      overallScore: before.overall + 7,
    }));
    expect(await scoresOf(me())).toEqual({
      daily: before.daily + 7, weekly: before.weekly + 7, monthly: before.monthly + 7, overall: before.overall + 7,
    });
  }, 120000);

  it("sets today's score when editing, moving the other boards by the same difference", async () => {
    await call('updateUserScore', { userId: [me()], score: 4, logType: 'add' });
    const before = await scoresOf(me());
    const result = await call('updateUserScore', { userId: [me()], score: 2, logType: 'edit' });
    const expected = {
      daily: 2,
      weekly: before.weekly - before.daily + 2,
      monthly: before.monthly - before.daily + 2,
      overall: before.overall - before.daily + 2,
    };
    expect(result).toEqual(jasmine.objectContaining({
      userId: me(),
      dailyScore: expected.daily,
      weeklyScore: expected.weekly,
      monthlyScore: expected.monthly,
      overallScore: expected.overall,
    }));
    expect(await scoresOf(me())).toEqual(expected);
  }, 120000);

  it('finds the person by their email', async () => {
    const before = await scoresOf(me());
    expect(await call('updateUserScore', { userId: [contract.user.email], score: 1, logType: 'add' }))
      .toEqual(jasmine.objectContaining({ userId: me(), overallScore: before.overall + 1 }));
  }, 120000);

  it('takes a single person, as callers sent it before', async () => {
    const before = await scoresOf(me());
    expect(await call('updateUserScore', { userId: me(), score: 1 })).toEqual(jasmine.objectContaining({ userId: me(), dailyScore: before.daily + 1 }));
  }, 120000);

  it('announces the score change', async () => {
    const before = await scoresOf(me());
    buildfire.services.contract.events.send.calls.reset();
    await call('updateUserScore', { userId: [me()], score: 5 });
    const sends = buildfire.services.contract.events.send.calls.all().filter((send) => send.args[0] === 'scoreUpdated');
    expect(sends.length).toBe(1);
    expect(sends[0].args[1]).toEqual(jasmine.objectContaining({
      user: jasmine.objectContaining({ userId: me() }),
      change: 'Added',
      points: 5,
      dailyScore: before.daily + 5,
      weeklyScore: before.weekly + 5,
      monthlyScore: before.monthly + 5,
      overallScore: before.overall + 5,
    }));
  }, 120000);

  describe('refuses, changes no score and announces nothing', () => {
    let before;
    beforeEach(async () => {
      await call('updateUserScore', { userId: [me()], score: 1 });
      before = await scoresOf(me());
      buildfire.services.contract.events.send.calls.reset();
    }, 120000);
    afterEach(async () => {
      expect(buildfire.services.contract.events.send).not.toHaveBeenCalled();
      expect(await scoresOf(me())).toEqual(before);
    }, 120000);

    it('without a person', async () => {
      expect(await refusal(call('updateUserScore', { score: 5 }))).toEqual(refused('validation', 'userId'));
    });

    it('with an empty list of people', async () => {
      expect(await refusal(call('updateUserScore', { userId: [], score: 5 }))).toEqual(refused('validation', 'userId'));
    });

    it('with more than one person', async () => {
      expect(await refusal(call('updateUserScore', { userId: [me(), OTHER._id], score: 5 }))).toEqual(refused('validation', 'userId'));
    });

    it('with an empty person', async () => {
      expect(await refusal(call('updateUserScore', { userId: [''], score: 5 }))).toEqual(refused('validation', 'userId'));
    });

    it('without a score', async () => {
      expect(await refusal(call('updateUserScore', { userId: [me()] }))).toEqual(refused('validation', 'score'));
    });

    it('with a score of null', async () => {
      expect(await refusal(call('updateUserScore', { userId: [me()], score: null }))).toEqual(refused('validation', 'score'));
    });

    it('with a score that is not a number', async () => {
      expect(await refusal(call('updateUserScore', { userId: [me()], score: '5' }))).toEqual(refused('validation', 'score'));
    });

    it('with a change it does not offer', async () => {
      expect(await refusal(call('updateUserScore', { userId: [me()], score: 5, logType: 'double' }))).toEqual(refused('validation', 'logType'));
    });

    it('with an id nobody has', async () => {
      expect(await refusal(call('updateUserScore', { userId: [NOBODY_ID], score: 5 }))).toEqual(refused('notFound', NOBODY_ID));
    });

    it('with an email nobody has', async () => {
      const email = nobodyEmail();
      expect(await refusal(call('updateUserScore', { userId: [email], score: 5 }))).toEqual(refused('notFound', email));
    });
  });
});

contract.describe('updateUserScoresAdvanced', () => {
  beforeEach(standIns);

  it('changes every score given, and reports each', async () => {
    const before = await scoresOf(me());
    const result = await call('updateUserScoresAdvanced', { scores: [{ userId: [me()], score: 3 }] });
    expect(result).toEqual(jasmine.objectContaining({
      scores: [jasmine.objectContaining({ index: 0, id: me() })],
      succeeded: 1,
      failed: 0,
    }));
    expect((await scoresOf(me())).overall).toBe(before.overall + 3);
  }, 120000);

  it('changes the scores of several people, each the way it is asked', async () => {
    withOtherPerson();
    await call('updateUserScore', { userId: [me()], score: 2 });
    const mine = await scoresOf(me());
    const theirs = await scoresOf(OTHER._id);
    const result = await call('updateUserScoresAdvanced', {
      scores: [{ userId: [me()], score: 6, logType: 'edit' }, { userId: [OTHER._id], score: 4, logType: 'add' }],
    });
    expect(result).toEqual(jasmine.objectContaining({
      scores: [jasmine.objectContaining({ index: 0, id: me() }), jasmine.objectContaining({ index: 1, id: OTHER._id })],
      succeeded: 2,
      failed: 0,
    }));
    expect((await scoresOf(me())).daily).toBe(6);
    expect((await scoresOf(me())).overall).toBe(mine.overall - mine.daily + 6);
    expect((await scoresOf(OTHER._id)).overall).toBe(theirs.overall + 4);
  }, 180000);

  it('announces each score change', async () => {
    buildfire.services.contract.events.send.calls.reset();
    await call('updateUserScoresAdvanced', { scores: [{ userId: [me()], score: 1 }] });
    const sends = buildfire.services.contract.events.send.calls.all().filter((send) => send.args[0] === 'scoreUpdated');
    expect(sends.length).toBe(1);
    expect(sends[0].args[1]).toEqual(jasmine.objectContaining({ user: jasmine.objectContaining({ userId: me() }), change: 'Added', points: 1 }));
  }, 120000);

  describe('refuses the whole list, and changes no score', () => {
    let before;
    beforeEach(async () => {
      await call('updateUserScore', { userId: [me()], score: 1 });
      before = await scoresOf(me());
      buildfire.services.contract.events.send.calls.reset();
    }, 120000);
    afterEach(async () => {
      expect(buildfire.services.contract.events.send).not.toHaveBeenCalled();
      expect(await scoresOf(me())).toEqual(before);
    }, 120000);

    it('when it is empty', async () => {
      expect((await refusal(call('updateUserScoresAdvanced', { scores: [] }))).code).toBe('validation');
    });

    it('when it is left out', async () => {
      expect(await refusal(call('updateUserScoresAdvanced', {}))).toEqual(refused('validation', 'scores'));
    });

    it('when it holds more than 50 entries', async () => {
      const scores = Array.from({ length: 51 }, () => ({ userId: [me()], score: 1 }));
      expect((await refusal(call('updateUserScoresAdvanced', { scores }))).code).toBe('validation');
    });

    it('when one entry is invalid', async () => {
      const scores = [{ userId: [me()], score: 2 }, { userId: [me()], score: 'two' }];
      expect(await refusal(call('updateUserScoresAdvanced', { scores }))).toEqual(refused('validation', 'score'));
    });

    it('when one person is nobody the app has', async () => {
      const scores = [{ userId: [me()], score: 2 }, { userId: [NOBODY_ID], score: 2 }];
      expect(await refusal(call('updateUserScoresAdvanced', { scores }))).toEqual(refused('notFound', NOBODY_ID));
    });

    it('when the same person is listed twice', async () => {
      const scores = [{ userId: [me()], score: 2 }, { userId: [me()], score: 3, logType: 'edit' }];
      expect((await refusal(call('updateUserScoresAdvanced', { scores }))).code).toBe('validation');
    });
  });
});

// controlBackground only: only the app owner resets the leaderboard.
contract.describe('resetLeaderboard', () => {
  beforeEach(standIns);

  it('clears every board, and says which', async () => {
    await call('updateUserScore', { userId: [me()], score: 5, logType: 'add' });
    expect(await call('resetLeaderboard', {})).toEqual(jasmine.objectContaining({
      cleared: jasmine.arrayContaining(PERIODS),
    }));
    const boards = await Promise.all(PERIODS.map((period) => call('listScores', { period })));
    boards.forEach((board) => expect(board.scores).toEqual([]));
  }, 120000);

  it('lets scores be added again afterwards', async () => {
    await call('resetLeaderboard', {});
    expect(await call('updateUserScore', { userId: [me()], score: 3 })).toEqual(jasmine.objectContaining({
      dailyScore: 3, weeklyScore: 3, monthlyScore: 3, overallScore: 3,
    }));
    expect(await scoresOf(me())).toEqual({
      daily: 3, weekly: 3, monthly: 3, overall: 3,
    });
  }, 120000);

  it('clears boards that are already empty', async () => {
    await call('resetLeaderboard', {});
    expect((await call('resetLeaderboard', {})).cleared).toEqual(jasmine.arrayContaining(PERIODS));
    const boards = await Promise.all(PERIODS.map((period) => call('listScores', { period })));
    boards.forEach((board) => expect(board.scores).toEqual([]));
  }, 120000);
});
