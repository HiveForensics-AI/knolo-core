# Keytab `KVNO` and Encryption Type (`enctype`) Alignment

When a service account password rotates in AD or KDC, its Key Version Number (`KVNO`) increments. Any server holding an older keytab immediately fails ticket decryption with `Decrypt integrity check failed` or `Key version number for principal in key table is incorrect`.

## Diagnosing keytab vs KDC mismatches fast

- Inspect every keytab entry with `klist -ktKe /etc/service.keytab`: verify (1) exact principal name, (2) exact `KVNO` matching `kvno HTTP/app.corp.example@CORP.EXAMPLE`, and (3) overlapping `enctype`!
- Modern AD and MIT Kerberos disable weak `RC4-HMAC` (`arcfour-hmac`) and `DES` in favor of `aes256-cts-hmac-sha1-96` and `aes128-cts-hmac-sha1-96`. On Active Directory service accounts, set `msDS-SupportedEncryptionTypes = 24` (`0x18` = AES128 + AES256) AND rotate the account password ONCE after enabling AES so AD actually generates AES keys in the KDC database!
- Lock keytab file permissions strictly to `0400` / `0600` owned by the service UID — anyone who can read a keytab can forge service tickets or impersonate that principal.
