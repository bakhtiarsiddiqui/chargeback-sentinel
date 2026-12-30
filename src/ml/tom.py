"""Small supervised intent model. Classifies questions, never predicts financial facts."""
import re

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.pipeline import FeatureUnion
from sklearn.svm import LinearSVC

# Only authored examples. No live messages or account records are used in fitting.
EXAMPLES = {
    "definition": "what is a chargeback|what does chargeback mean|chargeback vs refund|what is a dispute|explain chargebacks|define a chargeback|how does a chargeback work|difference between refund and chargeback",
    "reason": "why did i get a chargeback|why is this payment flagged|what went wrong|what happened here|explain the complaint|why was money taken|what is the customer saying|why was it disputed|reason for charge back|is this fraud|reason code|explain this dispute|why did the customer file a claim|what triggered this|what caused the dispute|what does this mean|why|why am i being charged back|what does this complaint mean|please explain this to me in simple terms|explain my case",
    "evidence": "evidence|show the proof|what records can i use|what documents do i need|what is missing|paperwork|which files are attached|which files should i upload|what to provide|invoice and proof of delivery|how can i prove it|where can i get my tracking proof|the product was delivered|i have proof of delivery|i have tracking|what should i collect|what do i submit|what if i have no proof|what if i cannot find my receipt|what is needed to contest|missing docs|how to get these documents",
    "contest": "contest|contest and resolve this|how to fight it|how can i challenge the chargeback|how can i dispute this|how to respond to this claim|how do i resolve it|how do i fix this|what should i do now|next steps|what are my options|where can i upload the evidence|how to file an appeal|which steps should i take|how to defend my payment|walk me through contesting|how to submit evidence to razorpay|steps to recover the amount|how to settle this|tell me what to do|next step for resolution|how can i resolve the chargeback",
    "deadline": "deadline|what is the last date|how long do i have|when is my reply due|how many days are left|how much time is left|when must i submit|by when do i respond|is it too late|did the deadline pass|when does the window close|what date to contest by|when does it expire|time limit",
    "settlement": "settlement|when will i get paid|when will i receive payment|can i recover the money|can i get my money back|how to get the funds released|where did my money go|will my payout be credited|does won mean paid|will i receive my payment|how do i recover my payment|can you guarantee recovery|where is my money|when will the money come back|how long until i get paid",
    "status": "payment details|transaction details|tell me about this order|how much do i stand to lose|show the amount|how much is disputed|payment method|how was it paid|what date was this payment made|what is the transaction id|has the dispute been won|what is the status|what stage are we in|under review|has it been resolved|summary of this payment|is it still open|is this disputed|tell me about this transaction|how much did the buyer pay|what is the order number",
    "refund": "refund|should i issue a refund|i already refunded them|i already gave the money back|customer got refunded|accept the dispute|what happens if i accept|do i need to refund twice|can i give a credit|credit not processed|i want to accept the chargeback|the customer is right|i agree with this claim",
    "draft": "draft a reply|prepare a response|write a letter|can you draft it|what should i write|compose an explanation|give me a template|write my response|help me word this|draft a cover note|sample rebuttal|how to explain this to the bank|generate a contest letter",
    "overview": "show my transactions|how many payments do i have|overview of my business|how is my store doing|summarize my account|all my chargebacks|show me my disputes|what is my chargeback rate|how many are flagged|total payments|total revenue|how many open disputes|how many chargebacks are there|which payments got chargebacks|how much money is at risk|store summary|list flagged transactions",
    "risk": "what are my chances of winning|show model score|are we likely to win|risk signals|what is the risk|likelihood of recovery|odds of winning the dispute|win probability|risk assessment|prediction|show me the prediction|run an analysis|is the case strong|can i win this|how confident are you|estimate my odds",
    "prevent": "how to prevent this in future|how to avoid chargebacks|reduce dispute risk|avoid disputes next time|improve my store|prevention tips|stop it happening again|how to avoid this problem",
    "help": "hello|hi tom|who are you|what can you help with|help|hey|good morning|what can i ask|what can you do|thank you|thanks tom|how are you",
}
pairs = [(s, label) for label, samples in EXAMPLES.items() for s in samples.split("|")]
questions, labels = zip(*pairs)
vectorizer = FeatureUnion([
    ("words", TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True)),
    ("spelling", TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True)),
])
vectors = vectorizer.fit_transform(questions)
classifier = LinearSVC(C=2, random_state=21).fit(vectors, labels)


def classify(message: str) -> dict:
    # Separate compound requests so a merchant can ask why and how to respond together.
    parts = re.split(r"[?;]|\band (?=how|why|when|where|what|which|can|do|will)\b",
                     message.casefold().strip())
    intents = []
    ignored = set("what where how the an a does do can i my me is it this are with to did for of in and tell about if will you have that please".split())
    keywords = set(vectorizer.transformer_list[0][1].vocabulary_) - ignored
    for q in [s.strip() for s in parts if s.strip()][:3]:
        if not keywords.intersection(re.findall(r"\w+", q)):
            continue
        sample = vectorizer.transform([q])
        if (vectors @ sample.T).max() / 2 < 0.16:
            continue
        scores = classifier.decision_function(sample)[0]
        best = scores.argmax()
        if scores[best] > -0.65:
            label = str(classifier.classes_[best])
            if label not in intents:
                intents.append(label)
    return {"intents": intents, "model": "Tom intent SVM v1"}

