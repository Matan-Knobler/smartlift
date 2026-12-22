"""Passwords that attackers try first. Sign-up refuses them, because a long but famous password
("password123") falls in seconds. The list is kept in the project: no outside service is called.

Only passwords of 8 characters or more matter here, as shorter ones are already refused by the length check.
They are compared in lowercase, so "Password1" and "password1" are the same entry."""

COMMON_PASSWORDS = frozenset(
    """
    12345678 123456789 1234567890 12345678910 123123123 111111111 1111111111 000000000 0000000000
    11111111 22222222 33333333 44444444 55555555 66666666 77777777 88888888 99999999 00000000
    87654321 987654321 9876543210 123321123 12341234 1234qwer 1q2w3e4r 1q2w3e4r5t 1q2w3e4r5t6y
    1qaz2wsx 1qaz2wsx3edc 2wsx3edc qwertyui qwertyuiop qwerty12 qwerty123 qwerty1234 qwerty12345
    qwer1234 qazwsxedc asdfghjk asdfghjkl asdf1234 zxcvbnm1 zxcvbnm123 zxcvbnm asdasdasd
    password password1 password12 password123 password1234 password12345 passw0rd pa$$word p@ssw0rd
    p@ssword p@$$w0rd passw0rd1 password! password1! password123! passwort changeme changeme123
    letmein1 letmein123 welcome1 welcome12 welcome123 admin123 admin1234 administrator adminadmin
    iloveyou iloveyou1 iloveyou123 iloveyou2 princess1 sunshine1 sunshine monkey123 football
    football1 baseball basketball soccer123 superman batman123 trustno1 dragon123 master123
    shadow123 michael1 jordan23 jennifer1 charlie1 abc12345 abcd1234 abcde12345 abcdefgh abcdefg1
    abc123456 aaaaaaaa aaaaaaaa1 aaaa1111 a1b2c3d4 a1234567 a12345678 a123456789 q1w2e3r4 q1w2e3r4t5
    qq123456 qqqqqqqq zaq12wsx zaq1zaq1 yourpassword
    secret123 test1234 testtest test12345 testing123 default1 guest1234 user1234 login123 loginlogin
    internet computer computer1 killer123 starwars starwars1 pokemon1 minecraft minecraft1 fortnite1
    pass1234 pass12345 pass123456 passpass passpass1 love1234 lovelove lovely123 freedom1 whatever
    whatever1 qwertyqwerty ashley123 daniel123 matthew1 thomas123 jessica1 hannah123 nicole123
    smartlift smartlift1 smartlift123 gymgymgym workout1 workout123 fitness123 bodybuilding
    israel123 israel1948 shalom123 shalom12 ahavti123 ahavatchaim todaraba 1q2w3e4r! 12qwaszx
    123qweasd 123qweasdzxc 123abc123 123456abc 123456aa 123456qq 1234567a 1234567q 12345qwert
    6666666 7777777 7654321 11223344 12121212 12131415 13579246 14789632 147258369 159357159
    1357924680 2468013579 01234567 012345678 0123456789 10203040 100200300 112233445 1122334455
    """.split()
)
# Seven characters or fewer are refused by the length check already, so they are left out of the list
COMMON_PASSWORDS = frozenset(word for word in COMMON_PASSWORDS if len(word) >= 8)


def is_common_password(password: str) -> bool:
    """True when the password is on the list, whatever the capital letters."""
    return password.casefold() in COMMON_PASSWORDS
