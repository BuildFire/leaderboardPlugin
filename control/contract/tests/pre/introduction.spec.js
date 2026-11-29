// introduction: the carousel and the description shown behind the leaderboard.
const call = (operation, parameters) => new Promise((resolve, reject) => contract.invoke(operation, parameters,
  (error, result) => (error ? reject(error) : resolve(result))));
const slides = [
  { title: 'Pre slide', iconUrl: 'https://example.com/pre-slide.png', action: 'noAction' },
  {
    title: 'Pre link slide', iconUrl: 'https://example.com/pre-link-slide.png', action: 'linkToWeb', url: 'https://example.com',
  },
];
const html = '<p>Pre introduction</p>';

contract.describe('getIntroduction', () => {
  it('shows the carousel and the description', async () => {
    // Only the control panel saves the introduction; the app's run reads what the control run saved.
    if (contract.host === 'control') {
      spyOn(buildfire.messaging, 'sendMessageToWidget');
      await call('updateCarousel', { carouselItems: slides });
      await call('updateDescription', { description: html });
    }
    expect(await call('getIntroduction', {})).toEqual(jasmine.objectContaining({
      carouselItems: jasmine.any(Array), description: jasmine.any(String),
    }));
  });
});

contract.describe('updateCarousel', () => {
  beforeEach(() => spyOn(buildfire.messaging, 'sendMessageToWidget'));

  it('replaces the carousel images', async () => {
    expect(await call('updateCarousel', { carouselItems: slides })).toEqual(jasmine.objectContaining({
      carouselItems: [jasmine.objectContaining(slides[0]), jasmine.objectContaining(slides[1])],
    }));
  });
});

contract.describe('updateDescription', () => {
  beforeEach(() => spyOn(buildfire.messaging, 'sendMessageToWidget'));

  it('replaces the description', async () => {
    expect(await call('updateDescription', { description: html })).toEqual(jasmine.objectContaining({ description: html }));
  });
});
