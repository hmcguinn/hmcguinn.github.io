---
title: "Security and disaster recovery recommendations for family and friends"
date: 2026-12-02T23:00:00-08:00
draft: false
toc: true
---


If you’re home for the holidays this year with your family, you should take some time to make sure your (and their) digital ecosystem is set up for success. It’s much easier to do this now than go through a scramble after an account has been compromised.

#### Guiding principles

These are 80-20 recommendations to improve security and disaster recovery. They are designed to be easy to implement, provide immediate impact, and be generally appropriate for most people’s threat model. While I endorse using [Qubes OS for improved security](https://www.qubes-os.org/), I also recognize that it’s not a realistic option for my parents or non-technical friends. These recommendations are designed to have few-to-no usability tradeoffs.

The two main principles guiding these recommendations are:

- Security  
- Disaster recovery

Sometimes these are at odds\!

#### My recommendations

##### Account login

##### 1. Use a password manager and unique passwords

Using a password manager to generate unique, strong passwords is by far the highest ROI thing you can do to keep yourself safe online. The majority of compromises happen because of weak, reused, or previously compromised passwords.

Beyond making it easy to generate strong, unique passwords, password managers have a few benefits:

- Many will alert you to compromised credentials  
- It’s nice to not have to manually type passwords\!  
- Password managers with shared vaults mean no more asking mom for the Netflix password.

I use [1Password](https://1password.com/) since I like the interface, they have a [strong security program](https://support.1password.com/security-assessments/), and a more [sound security architecture](https://agilebits.github.io/security-design/) than some of their competitors. If your employer uses 1Password, it [includes a free family account (separate from your work account) for everyone in the company](https://support.1password.com/explore/business/#1password-families).

Whichever password manager you choose, I recommend setting it up across all your devices and disabling your browser’s built-in manager. There’s a good guide for that [here](https://support.1password.com/disable-browser-password-manager/). You should also think about the recovery story for your password manager, storing the [emergency kit](https://support.1password.com/emergency-kit/) in a safe place or using 1Password Families so a [family organizer can recover an account](https://support.1password.com/recovery/). 

You should also check [Have I Been Pwned](https://haveibeenpwned.com) to look for past data breaches and rotate affected passwords. 

##### 2. Enable 2FA for accounts

All accounts that support 2FA should have it enabled. In order of preference: 

`passkey > security key > authenticator app code > text message code`

Passkeys and hardware tokens both provide phishing resistance, but physical hardware tokens are easier to lose and get wrong. While support for passkeys is still nascent for a lot of sites (especially banks), [passkeys.directory](https://passkeys.directory/) has a nice UI that shows where they can be enabled.

One place I think you absolutely must enable passkeys is your Gmail. It’s well-supported, and your email is the root of your digital identity.

##### Account and disaster recovery

##### 3. Set up a recovery email

Since you’ve enabled 2FA for your email, you need to make sure that should you lose access to your second factor, you can recover the account.

For Gmail, you should set up a recovery email, recovery phone, backup codes, and a recovery contact. You can see the steps for that [here](https://support.google.com/accounts/answer/183723?hl=en&ref_topic=7188671#zippy=%2Crecovery-contact%2Crecovery-phone-number%2Crecovery-email-address).

##### 4. Setup a legacy and recovery contact for Apple

You should setup a trusted friend as a recovery contact for your [Apple account](https://support.apple.com/en-us/102641).

While not strictly a security measure, you should also consider setting up a [legacy contact for your iCloud account](https://support.apple.com/en-us/102631). This enables someone to access your iCloud account after your death. 

##### 5. Use iCloud or OneDrive for backups

Important files need to be backed up to the cloud. This is easy to do with iCloud for Macs or with OneDrive for Windows devices.

##### Attack protection

##### 6. Turn on SIM protection

SMS 2FA should be avoided wherever possible, but it is unfortunately still required at a number of banks. You should enable additional protection against SIM swapping attacks with your mobile carrier.

- [AT\&T](https://www.att.com/support/article/wireless/000102016/)  
- [T-Mobile](https://www.t-mobile.com/support/plans-features/help-with-t-mobile-account-fraud#SIM)  
- [Verizon](https://www.verizon.com/support/knowledge-base-309294/)

##### 7. Freeze your credit

It’s free and easy to freeze your credit at the three major credit bureaus:

- [Experian](https://www.experian.com/help/credit-freeze/)  
- [Equifax](https://www.equifax.com/personal/help/article-list/-/h/a/place-lift-remove-security-freeze/)  
- [TransUnion](https://www.transunion.com/credit-freeze/credit-freeze-faq#adding-freeze-0)

In true anti-consumer fashion, some of the credit bureaus have paid products that are similarly named. Experian has [CreditLock](https://www.experian.com/protection/creditlock/) and Equifax has [security lock](https://www.equifax.com/personal/help/article-list/-/h/a/lock-equifax-credit-report/). Don’t pay for these. 

##### 8. Enable Private Relay (or use Mullvad VPN)

While [it's technically not a VPN](https://support.apple.com/en-us/102602), if you pay for iCloud, Private Relay is easy to enable and gives some anonymity benefits for online browsing when using Apple devices.

If this is an area that’s important to you, I recommend thinking about what you’re looking to get out of a VPN. The [EFF has a guide here](https://ssd.eff.org/module/choosing-vpn-thats-right-you) and I strongly endorse [Mullvad](https://mullvad.net/en).

##### 9. Use an ad blocker

If you use Firefox, you should use [uBlock Origin](https://ublockorigin.com/). On Chromium-based browsers, with Manifest V3, it’s been neutered, but [uBlock Origin Lite](https://chromewebstore.google.com/detail/ublock-origin-lite/ddkjiahejlhfcafbddmgiahcphecmpfh?hl=en) still provides benefits. 

##### 10. Turn on Advanced Data Protection

Enable [Advanced Data Protection](https://support.apple.com/en-us/108756) to end-to-end encrypt your data stored in iCloud. Once it’s on, Apple can’t help you recover your data if you lose access to all of your devices and don’t have your recovery key or a recovery contact. Set up a recovery contact (see #4) before you turn it on.

##### 11. Be aware of scams 

Most scams create a sense of urgency: that some action needs to be taken immediately. Talk through common scams with your family to make them aware that they should hang up and be wary of taking actions based on people contacting them. If something seems off, they should call back on a number you look up yourself, like the one on the back of your card.

##### 12. Anti-deepfake code phrase

You should establish some pre-shared code to know that you are communicating with family members or trusted friends.

This should not be something like the name of the street you grew up on. Instead, generate a random phrase (*the yellow submarine in the sky*) that you’ll remember and can use to verify identity over the phone.

##### 13. Use 1.1.1.2 for DNS resolution

Cloudflare runs the 1.1.1.1 DNS resolver which has some [privacy benefits](https://developers.cloudflare.com/1.1.1.1/privacy/public-dns-resolver/) compared to letting your ISP resolve your DNS.

They also run 1.1.1.2, which blocks malware. While I’m not sure how effective it actually is at blocking malware, it almost certainly can’t hurt and is a set-and-forget option for family members. 

##### 14. Make sure automatic software updates are enabled

Enabling automatic software updates makes sure that your systems are patched against known vulnerabilities. 

#### Checklist

- [ ] **Account login**  
  - [ ] Set up a password manager  
  - [ ] Check Have I Been Pwned and rotate breached passwords  
  - [ ] Store your password manager’s emergency kit somewhere safe  
  - [ ] Enable 2FA  
- [ ] **Account and disaster recovery**  
  - [ ] Account recovery for your email (recovery email, phone, backup codes, recovery contact)  
  - [ ] Apple recovery and legacy contacts  
  - [ ] Enable a cloud backup service   
- [ ] **Attack protection**  
  - [ ] SIM protection   
  - [ ] Freeze credit   
  - [ ] Private Relay or VPN  
  - [ ] Ad blocker   
  - [ ] Advanced Data Protection   
  - [ ] Talk through common scams  
  - [ ] Anti-deepfake code phrase  
  - [ ] Set your DNS resolver   
  - [ ] Enable automatic software updates 

#### Going further

This guide is tailored towards non-technical family members and friends, whose threat model is relatively straightforward, so these steps are easy to implement. It intentionally does not make tradeoffs that impact usability.

These steps will **not** protect against mass or targeted surveillance. If that’s a consideration, more tradeoffs (read: pain) are needed. I recommend [this](https://turntrout.com/advanced-privacy) guide by TurnTrout and the [Surveillance Self-Defense Guide](https://ssd.eff.org/) by the Electronic Frontier Foundation.

If you have questions about this guide, or disagree with something, please [reach out](https://hmcguinn.com/about/).
