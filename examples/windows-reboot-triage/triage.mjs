// Each input is a locally delimited, single-device restart interval.
// Only fixed search terms can leave the caller. No event text is forwarded.
const topics = {
  correlation: 'unclean restart',
  code: 'decimal BugcheckCode',
  request: 'shutdown intent',
  scope: 'numeric event',
};

export function topicsFor(records) {
  const topicsForInterval = new Set();
  for (const { channel, provider, id, bugcheckCode } of records) {
    if (channel !== 'System') continue;
    if (provider === 'User32' && id === 1074) {
      topicsForInterval.add(topics.request);
    }
    if (provider === 'EventLog' && id === 6008) {
      topicsForInterval.add(topics.correlation);
    }
    if (provider === 'Microsoft-Windows-Kernel-Power' && id === 41) {
      topicsForInterval.add(topics.correlation);
      if (
        Number.isInteger(bugcheckCode) &&
        bugcheckCode > 0 &&
        bugcheckCode <= 0xffffffff
      ) {
        topicsForInterval.add(topics.code);
      }
    }
    if (
      provider === 'Microsoft-Windows-WER-SystemErrorReporting' &&
      id === 1001
    ) {
      topicsForInterval.add(topics.code);
    }
  }
  return topicsForInterval.size
    ? [...topicsForInterval].sort()
    : [topics.scope];
}
