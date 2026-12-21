# Proposal (B7): stuck role alerts

**The problem, in Alex's words.** "By the time I hear a team is struggling to fill an ML role, three other agencies are already in the CTO's inbox. I want to be the first call on the day they give up doing it themselves."

**What Parts A and B showed.** The strongest signal in both parts was not a new job ad. It was a role the company could not fill. Reflexivity has had two London ML roles open since January. PhysicsX first posted its Senior Research Scientist role in April and put it back up on 3 December. A new ad means the internal team is about to try. A repost means they tried and it did not work, which is when an agency fee is easiest to justify. The Monday list catches these once a week, up to six days late.

**Who uses it, and how often.** Alex, and later his two consultants. A short alert on the day a tracked role is reposted or passes 60 days open. In this week's data that would be about three to five alerts a week, not a daily feed.

**The smallest version worth shipping.** Run the existing pull every morning instead of every Monday. When a role Alex could place is reposted, or crosses 60 days open, at a company that fits his rules, send one email: the role, how long it has been open, the contact, and a first message that opens on that fact. One click opens the same review page to approve or rewrite it. No new screens, no new data sources. The pull, the classifier, the repost check and the review page already exist.

**How success is measured within 30 days.**
- Alex acts on (approves or rewrites) at least half of the alerts. Below a third, the signal is noise and the thresholds need changing.
- Median time from repost to Alex's decision is under two days. Today it can be up to a week.
- Alex records at least three conversations that began from an alert. Replies and placements are his to judge, so no promise is made on either.

**What it costs to run.** The first full run read 3,919 job ads for $0.06 in model spend, and a repeat run costs nothing because each ad is classified once. Daily runs should stay under $2 a month. Hosting and the database fit the free tiers at one agency. Email would add a free tier sender.

**What could go wrong.**
- A repost can be housekeeping, not a failed search. Some boards refresh dates automatically. The 21 day gap rule cuts most of this, and the alert shows both dates so Alex can judge.
- History is thin at first. The system only knows what it has seen since 17 December, plus the first posted dates boards publish. Lever and Workable publish less than Greenhouse and Ashby.
- Contacts go stale. None of this week's three companies names its hiring manager in public, and six seed records have been wrong on size, stage or ownership. Every alert keeps the "check first" note and nothing sends without Alex.
- More alerts could mean more unsolicited messages. The cap stays at Alex's approval, one message per company, with protected clients held out.
