---
"@infrascan/aws-kms-scanner": minor
---

Add a KMS scanner. It records a regional inventory of KMS keys, with each key's spec, usage, origin, manager, state and algorithms, so asymmetric (RSA/ECC) keys can be told apart from symmetric ones. The aliases targeting each key are attached to its node.
