export const SAMPLE_PAPER_RAW = `<<<SUN_GATE_PAPER>>>
EXAM_ID: SUN_2027_W01_SAMPLE
SUNDAY_DATE: 2027-01-03
TARGET_EXAM: GATE DA
SYLLABUS: Probability & Statistics (Conditional Probability, Bayes Theorem, Expectation & Variance, Distributions, Continuous & Discrete RVs)
TOTAL_QUESTIONS: 6
TOTAL_MARKS: 9
DURATION_MINUTES: 25

---Q---
ID: Q01
SECTION: General Aptitude
TYPE: MCQ
MARKS: 1
NEG: -1/3
TOPIC: Conditional Probability
DIFFICULTY: Easy
TAG: Dice, Sample Space
QUESTION:
Two fair six-sided dice are rolled independently. What is the probability that the sum of the two faces is divisible by $3$, given that at least one die shows a $4$?
OPTIONS:
A) $\\frac{1}{3}$
B) $\\frac{4}{11}$
C) $\\frac{2}{5}$
D) $\\frac{5}{11}$

---Q---
ID: Q02
SECTION: Core Subject
TYPE: MCQ
MARKS: 2
NEG: -2/3
TOPIC: Bayes Theorem
DIFFICULTY: Medium
TAG: Posterior Probability, Diagnostic Test
QUESTION:
A rare sensor fault occurs with prior probability $P(F) = 0.02$. An automated diagnostic check summarizes its confusion behavior in the table below:

| Test Result | Fault Present ($F$) | No Fault ($F^c$) |
| :--- | :---: | :---: |
| Positive ($+$) | $0.95$ | $0.05$ |
| Negative ($-$) | $0.05$ | $0.95$ |

If the diagnostic check returns Positive ($+$), what is the posterior probability $P(F \\mid +)$ that the sensor truly has a fault? (Round to 4 decimal places.)
OPTIONS:
A) $0.1900$
B) $0.2794$
C) $0.5000$
D) $0.9500$

---Q---
ID: Q03
SECTION: Core Subject
TYPE: MSQ
MARKS: 2
NEG: 0
TOPIC: Expectation & Variance
DIFFICULTY: Medium
TAG: Covariance, Independence, Linearity
QUESTION:
Let $X$ and $Y$ be two real-valued random variables with finite second moments. Which of the following statements is/are **ALWAYS TRUE**?
OPTIONS:
A) If $X$ and $Y$ are independent, then $\\operatorname{Cov}(X, Y) = 0$.
B) If $\\operatorname{Cov}(X, Y) = 0$, then $X$ and $Y$ are independent.
C) $\\mathbb{E}[aX + bY + c] = a\\mathbb{E}[X] + b\\mathbb{E}[Y] + c$ for any constants $a, b, c \\in \\mathbb{R}$, even if $X$ and $Y$ are dependent.
D) $\\operatorname{Var}(X - Y) = \\operatorname{Var}(X) - \\operatorname{Var}(Y)$ whenever $X$ and $Y$ are independent.

---Q---
ID: Q04
SECTION: Core Subject
TYPE: MSQ
MARKS: 1
NEG: 0
TOPIC: Probability Distributions
DIFFICULTY: Easy
TAG: Poisson, Binomial, Exponential, Normal
QUESTION:
Consider the standard probability distributions commonly used in data science and machine learning. Which of the following statements is/are **CORRECT**?
OPTIONS:
A) For a Poisson random variable $X \\sim \\operatorname{Poisson}(\\lambda)$, the mean equals the variance ($\\mathbb{E}[X] = \\operatorname{Var}(X) = \\lambda$).
B) For a Binomial random variable $X \\sim \\operatorname{Binomial}(n, p)$, the variance is $np(1 - p)$.
C) For an Exponential random variable $X \\sim \\operatorname{Exp}(\\lambda)$ with rate $\\lambda > 0$, $P(X > s + t \\mid X > s) = P(X > t)$ for all $s, t \\ge 0$.
D) For a standard normal random variable $Z \\sim \\mathcal{N}(0, 1)$, $P(Z \\le 0) = 0.25$.

---Q---
ID: Q05
SECTION: Core Subject
TYPE: NAT
MARKS: 1
NEG: 0
TOPIC: Continuous Random Variables
DIFFICULTY: Medium
TAG: PDF Normalization, Expected Value
QUESTION:
A continuous random variable $X$ has the probability density function:

$$f_X(x) = \\begin{cases} c x^2, & 0 \\le x \\le 2 \\\\ 0, & \\text{otherwise} \\end{cases}$$

Compute the expected value $\\mathbb{E}[X]$. (Answer accurate to 2 decimal places.)
OPTIONS:

---Q---
ID: Q06
SECTION: Core Subject
TYPE: NAT
MARKS: 2
NEG: 0
TOPIC: Discrete Random Variables
DIFFICULTY: Hard
TAG: Python, Variance, Expectation
QUESTION:
Consider the following Python function that computes the exact expected value and variance of a discrete distribution:

\`\`\`python
import numpy as np

def distribution_stats(values, probs):
    x = np.array(values, dtype=float)
    p = np.array(probs, dtype=float)
    mean = np.sum(x * p)
    var = np.sum(((x - mean) ** 2) * p)
    return mean, var

mu, v = distribution_stats([0, 1, 2, 3], [0.1, 0.3, 0.4, 0.2])
print(round(mu + v, 4))
\`\`\`

What value is printed to stdout? (Answer accurate to 2 decimal places.)
OPTIONS:

---KEY---
ID: Q01
ANS: B
TOLERANCE: 0
EXPLANATION:
Let $A$ be the event that at least one die shows a $4$, and $B$ be the event that the sum is divisible by $3$.

- Outcomes in $A$: $(4,1),(4,2),(4,3),(4,4),(4,5),(4,6),(1,4),(2,4),(3,4),(5,4),(6,4) \\implies |A| = 11$.
- Outcomes in $A \\cap B$ (sums divisible by $3$): $(4,2)$ (sum $6$), $(4,5)$ (sum $9$), $(2,4)$ (sum $6$), $(5,4)$ (sum $9$) $\\implies |A \\cap B| = 4$.

Therefore:
$$P(B \\mid A) = \\frac{|A \\cap B|}{|A|} = \\frac{4}{11}$$

**Shortcut:** Do not double-count $(4,4)$! There are $6 + 6 - 1 = 11$ outcomes, not $12$.

---KEY---
ID: Q02
ANS: B
TOLERANCE: 0
EXPLANATION:
By Bayes' Theorem:
$$P(F \\mid +) = \\frac{P(+ \\mid F) P(F)}{P(+ \\mid F) P(F) + P(+ \\mid F^c) P(F^c)}$$

Substitute the given values ($P(F) = 0.02$, $P(F^c) = 0.98$):
- Numerator: $0.95 \\times 0.02 = 0.019$
- False-positive term: $0.05 \\times 0.98 = 0.049$
- Denominator: $P(+) = 0.019 + 0.049 = 0.068$

$$P(F \\mid +) = \\frac{0.019}{0.068} = \\frac{19}{68} \\approx 0.2794$$

**Shortcut:** Base-rate fallacy trap — even with 95% sensitivity and specificity, a 2% base rate makes most positives false alarms!

---KEY---
ID: Q03
ANS: A,C
TOLERANCE: 0
EXPLANATION:
- **A (True):** Independence implies $\\mathbb{E}[XY] = \\mathbb{E}[X]\\mathbb{E}[Y]$, hence $\\operatorname{Cov}(X, Y) = \\mathbb{E}[XY] - \\mathbb{E}[X]\\mathbb{E}[Y] = 0$.
- **B (False):** Zero covariance only rules out *linear* correlation. Counterexample: $X \\sim \\text{Uniform}(-1, 1)$ and $Y = X^2$ gives $\\operatorname{Cov}(X, Y) = \\mathbb{E}[X^3] - 0 = 0$, yet $Y$ is completely determined by $X$.
- **C (True):** Linearity of expectation always holds regardless of dependence (assuming finite expectations).
- **D (False):** $\\operatorname{Var}(X - Y) = \\operatorname{Var}(X) + (-1)^2\\operatorname{Var}(Y) = \\operatorname{Var}(X) + \\operatorname{Var}(Y)$ for independent $X, Y$. Variances **add**, never subtract.

---KEY---
ID: Q04
ANS: A,B,C
TOLERANCE: 0
EXPLANATION:
- **A (True):** For $X \\sim \\operatorname{Poisson}(\\lambda)$, both $\\mathbb{E}[X] = \\lambda$ and $\\operatorname{Var}(X) = \\lambda$.
- **B (True):** A Binomial RV is the sum of $n$ independent $\\operatorname{Bernoulli}(p)$ trials, so $\\operatorname{Var}(X) = n \\cdot p(1 - p)$.
- **C (True):** The Exponential distribution is the unique *continuous* memoryless distribution.
- **D (False):** The standard normal distribution $\\mathcal{N}(0, 1)$ is symmetric around $0$, so $P(Z \\le 0) = 0.50$, not $0.25$.

---KEY---
ID: Q05
ANS: 1.5
TOLERANCE: 0.01
EXPLANATION:
First normalize $f_X(x)$ to find $c$:
$$\\int_0^2 c x^2 \\, dx = c \\left[ \\frac{x^3}{3} \\right]_0^2 = \\frac{8c}{3} = 1 \\implies c = \\frac{3}{8}$$

Next compute $\\mathbb{E}[X]$:
$$\\mathbb{E}[X] = \\int_0^2 x \\cdot \\frac{3}{8} x^2 \\, dx = \\frac{3}{8} \\int_0^2 x^3 \\, dx = \\frac{3}{8} \\left[ \\frac{x^4}{4} \\right]_0^2 = \\frac{3}{8} \\cdot 4 = 1.5$$

---KEY---
ID: Q06
ANS: 2.51
TOLERANCE: 0.01
EXPLANATION:
Compute the mean $\\mu = \\mathbb{E}[X]$:
$$\\mu = 0(0.1) + 1(0.3) + 2(0.4) + 3(0.2) = 0 + 0.3 + 0.8 + 0.6 = 1.7$$

Compute $\\mathbb{E}[X^2]$:
$$\\mathbb{E}[X^2] = 0(0.1) + 1(0.3) + 4(0.4) + 9(0.2) = 0 + 0.3 + 1.6 + 1.8 = 3.7$$

Compute the population variance $v = \\operatorname{Var}(X)$:
$$v = \\mathbb{E}[X^2] - \\mu^2 = 3.7 - (1.7)^2 = 3.7 - 2.89 = 0.81$$

Therefore:
$$\\mu + v = 1.7 + 0.81 = 2.51$$

**Note:** In NumPy, the code computes exact *population* variance using the provided probability mass function $p$, with no Bessel correction.
<<<END_PAPER>>>`;
