// introduction: the carousel and the description shown behind the leaderboard.
const call = (operation, parameters) => new Promise((resolve, reject) => contract.invoke(operation, parameters,
  (error, result) => (error ? reject(error) : resolve(result))));
const reason = (error) => String((error && error.message) || error);
// How a call was refused: its code (ContractOperationInvokeError.CODES) and its reason; fails the spec when the call succeeds.
const refusal = (promise) => promise.then(() => { fail('expected the call to be refused'); return {}; },
  (error) => ({ code: (error && error.code) || 'unknown', reason: reason(error) }));
// What a refusal is expected to be: its code, and a reason naming the text given.
const refused = (code, text) => ({ code, reason: jasmine.stringContaining(text) });
const unique = (label) => `Post ${label} (${contract.host}) ${Date.now()}`;

const slide = (label, picture = 'slide') => ({ title: unique(label), iconUrl: `https://example.com/${picture}.png`, action: 'noAction' });
const linkSlide = (label) => ({
  title: unique(label), iconUrl: 'https://example.com/link-slide.png', action: 'linkToWeb', url: 'https://example.com',
});

contract.describe('getIntroduction', () => {
  it('shows the carousel and the description', async () => {
    const introduction = await call('getIntroduction', {});
    expect(introduction).toEqual(jasmine.objectContaining({ carouselItems: jasmine.any(Array), description: jasmine.any(String) }));
    introduction.carouselItems.forEach((item) => expect(item).toEqual(jasmine.objectContaining({ iconUrl: jasmine.any(String) })));
  });

  it('changes nothing', async () => {
    const first = await call('getIntroduction', {});
    expect(await call('getIntroduction', {})).toEqual(first);
  });

  // Only the control panel changes the introduction: the app's run reads whatever the control run saved last.
  if (contract.host === 'control') {
    it('shows what the owner saved last', async () => {
      spyOn(buildfire.messaging, 'sendMessageToWidget');
      const carouselItems = [slide('shown slide'), linkSlide('shown link slide')];
      const description = `<p>${unique('shown description')}</p>`;
      await call('updateCarousel', { carouselItems });
      await call('updateDescription', { description });
      expect(await call('getIntroduction', {})).toEqual({ carouselItems, description });
    });
  }
});

// controlBackground only: the introduction is the app owner's content.
contract.describe('updateCarousel', () => {
  // Nothing here answers the widget's refresh message: a spy stands in for it.
  beforeEach(() => spyOn(buildfire.messaging, 'sendMessageToWidget'));
  const carousel = async () => (await call('getIntroduction', {})).carouselItems;

  it('replaces the images, in order, and returns them', async () => {
    const carouselItems = [slide('first slide', 'first'), linkSlide('second slide'), slide('third slide', 'third')];
    expect(await call('updateCarousel', { carouselItems })).toEqual({ carouselItems });
    expect(await carousel()).toEqual(carouselItems);
  });

  it('never keeps the images it replaces', async () => {
    await call('updateCarousel', { carouselItems: [slide('old slide'), slide('older slide')] });
    const carouselItems = [slide('new slide')];
    await call('updateCarousel', { carouselItems });
    expect(await carousel()).toEqual(carouselItems);
  });

  it('takes a single image, as callers sent it before', async () => {
    const one = slide('single slide');
    expect(await call('updateCarousel', { carouselItems: one })).toEqual({ carouselItems: [one] });
    expect(await carousel()).toEqual([one]);
  });

  it('removes every image with an empty list, and with null', async () => {
    await call('updateCarousel', { carouselItems: [slide('removed slide')] });
    expect(await call('updateCarousel', { carouselItems: [] })).toEqual({ carouselItems: [] });
    expect(await carousel()).toEqual([]);
    await call('updateCarousel', { carouselItems: [slide('removed again')] });
    expect(await call('updateCarousel', { carouselItems: null })).toEqual({ carouselItems: [] });
    expect(await carousel()).toEqual([]);
  });

  describe('refuses, and changes nothing', () => {
    let before;
    beforeEach(async () => {
      before = [slide('unchanged slide')];
      await call('updateCarousel', { carouselItems: before });
      buildfire.messaging.sendMessageToWidget.calls.reset();
    });
    afterEach(async () => {
      expect(buildfire.messaging.sendMessageToWidget).not.toHaveBeenCalled();
      expect(await carousel()).toEqual(before);
    });

    it('without the images', async () => {
      expect(await refusal(call('updateCarousel', {}))).toEqual(refused('validation', 'carouselItems'));
    });

    it('an image without its picture', async () => {
      const carouselItems = [slide('good slide'), { title: unique('no picture'), action: 'noAction' }];
      expect(await refusal(call('updateCarousel', { carouselItems }))).toEqual(refused('validation', 'carouselItems'));
    });

    it('images that are not action items', async () => {
      expect(await refusal(call('updateCarousel', { carouselItems: ['https://example.com/slide.png'] }))).toEqual(refused('validation', 'carouselItems'));
    });
  });
});

// controlBackground only: the introduction is the app owner's content.
contract.describe('updateDescription', () => {
  // Nothing here answers the widget's refresh message: a spy stands in for it.
  beforeEach(() => spyOn(buildfire.messaging, 'sendMessageToWidget'));
  const description = async () => (await call('getIntroduction', {})).description;

  it('replaces the description, keeping its formatting', async () => {
    const html = `<h2>${unique('heading')}</h2><p>Points <strong>double</strong> on <a href="https://example.com">weekends</a>.</p>`;
    expect(await call('updateDescription', { description: html })).toEqual({ description: html });
    expect(await description()).toBe(html);
  });

  it('takes plain text', async () => {
    const text = unique('plain description');
    expect(await call('updateDescription', { description: text })).toEqual({ description: text });
    expect(await description()).toBe(text);
  });

  it('removes the description with an empty text, and with null', async () => {
    await call('updateDescription', { description: `<p>${unique('removed')}</p>` });
    expect(await call('updateDescription', { description: '' })).toEqual({ description: '' });
    expect(await description()).toBe('');
    await call('updateDescription', { description: `<p>${unique('removed again')}</p>` });
    expect(await call('updateDescription', { description: null })).toEqual({ description: '' });
    expect(await description()).toBe('');
  });

  describe('refuses, and changes nothing', () => {
    let before;
    beforeEach(async () => {
      before = `<p>${unique('unchanged description')}</p>`;
      await call('updateDescription', { description: before });
      buildfire.messaging.sendMessageToWidget.calls.reset();
    });
    afterEach(async () => {
      expect(buildfire.messaging.sendMessageToWidget).not.toHaveBeenCalled();
      expect(await description()).toBe(before);
    });

    it('without the description', async () => {
      expect(await refusal(call('updateDescription', {}))).toEqual(refused('validation', 'description'));
    });

    it('a description that is not text', async () => {
      expect(await refusal(call('updateDescription', { description: 42 }))).toEqual(refused('validation', 'description'));
    });
  });
});
