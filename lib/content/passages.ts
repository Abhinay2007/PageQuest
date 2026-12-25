export type Lang = "hi" | "en";

export interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface Passage {
  id: string;
  bookId: string;
  title: string;
  lang: Lang;
  estMinutes: number;
  paragraphs: string[];
  fallbackQuiz: QuizQuestion[];
  funFact: string;
}

export interface Book {
  id: string;
  title: string;
  author: string;
  emoji: string;
  color: string;
  desc: string;
}

export const BOOKS: Book[] = [
  {
    id: "panchatantra",
    title: "Panchatantra",
    author: "Vishnu Sharma ki neeti-kathayein",
    emoji: "🦚",
    color: "#E96C2F",
    desc: "Chhoti-chhoti kahaniyan, badi seekh. Hindi me suno aur padho.",
  },
  {
    id: "alice",
    title: "Alice in Wonderland",
    author: "Lewis Carroll",
    emoji: "🐇",
    color: "#3133A3",
    desc: "Ek khargosh ke peeche ajab duniya ki sair. English padho, Hindi me suno.",
  },
  {
    id: "premchand",
    title: "Premchand ki Kahaniyan",
    author: "Munshi Premchand",
    emoji: "📚",
    color: "#1E7B4C",
    desc: "Aam logon ki kahani, dil ko chhoone wali. Hindi me.",
  },
];

export const PASSAGES: Passage[] = [
  {
    id: "panch-01",
    bookId: "panchatantra",
    title: "Kabootar aur Shikari",
    lang: "hi",
    estMinutes: 3,
    paragraphs: [
      "एक बड़े पेड़ पर कबूतरों का झुंड रहता था। उनका राजा चित्रग्रीव बहुत समझदार था। वह हर मुसीबत में सबको संभाल लेता था।",
      "एक दिन शिकारियों ने पेड़ के नीचे जाल बिछाया और उस पर दाने फैला दिए। कबूतर दाने खाने उतरे और जाल में फंस गए। सब घबराकर फड़फड़ाने लगे।",
      "तब राजा चित्रग्रीव बोला, डरो मत! हम सब एक साथ उड़ेंगे। मैंने सुना है कि एकता में बड़ी ताकत होती है। कबूतरों ने ऐसा ही किया।",
      "सारे कबूतर एक साथ उड़े और पूरा जाल लेकर आसमान में उड़ गए। शिकारी हैरान रह गया। वह बोला, ये चिड़ियाँ तो जाल समेत उड़ गईं!",
      "चित्रग्रीव अपने पुराने दोस्त चूहे के पास पहुँचा। चूहा जाल की रस्सियाँ एक-एक करके कुतरने लगा। थोड़ी देर में सारे कबूतर आज़ाद हो गए।",
      "कबूतरों ने राजा को धन्यवाद दिया। इस कहानी से हमें सीख मिलती है — मुसीबत में घबराना नहीं चाहिए। समय पर बुद्धि और सच्चे दोस्त ही काम आते हैं।",
    ],
    fallbackQuiz: [
      {
        question: "जाल में फँसने पर राजा चित्रग्रीव ने कबूतरों को क्या करने को कहा?",
        options: [
          "जोर-जोर से चिल्लाने को",
          "सब एक साथ उड़ने को",
          "शिकारी का इंतज़ार करने को",
          "अपने-अपने रास्ते अलग होने को",
        ],
        correctIndex: 1,
        explanation: "राजा ने कहा — सब एक साथ उड़ो, एकता में ताकत है। तभी जाल समेत उड़ना संभव हुआ।",
      },
      {
        question: "कबूतरों को जाल से किसने आज़ाद किया?",
        options: ["शिकारी ने", "चिड़िया ने", "चूहे दोस्त ने", "बंदर ने"],
        correctIndex: 2,
        explanation: "चित्रग्रीव का दोस्त चूहा रस्सियाँ कुतरकर सबको आज़ाद कर देता है।",
      },
      {
        question: "इस कहानी की सबसे बड़ी सीख क्या है?",
        options: [
          "अकेले रहना सबसे अच्छा है",
          "मुसीबत में बुद्धि और दोस्त काम आते हैं",
          "दाने कभी नहीं खाने चाहिए",
          "शिकारी से डरकर छिप जाना चाहिए",
        ],
        correctIndex: 1,
        explanation: "घबराहट नहीं — बुद्धि, एकता और सच्चा दोस्त ही मुसीबत से निकालते हैं।",
      },
    ],
    funFact: "पंचतंत्र की कहानियाँ करीब 2000 साल से बच्चों को नीति सिखा रही हैं — और 50 से ज़्यादा भाषाओं में अनूदित हो चुकी हैं!",
  },
  {
    id: "panch-02",
    bookId: "panchatantra",
    title: "कौवा और घड़ा",
    lang: "hi",
    estMinutes: 3,
    paragraphs: [
      "गर्मियों का मौसम था। एक कौवा बहुत प्यासा था। वह पानी की तलाश में इधर-उधर उड़ रहा था।",
      "तभी उसे एक घड़ा दिखा। कौवा खुशी-खुशी घड़े के पास गया, लेकिन घड़े के अंदर पानी बहुत नीचे था। उसकी चोंच पानी तक नहीं पहुँच रही थी।",
      "कौवा थोड़ी देर रुका और सोचने लगा। फिर उसे एक उपाय सूझा। आसपास छोटे-छोटे कंकड़ पड़े थे।",
      "कौवा एक-एक करके कंकड़ उठाकर घड़े में डालने लगा। कंकड़ों ने पानी की जगह घेर ली, इसलिए पानी धीरे-धीरे ऊपर आने लगा।",
      "जब पानी ऊपर आ गया तो कौवे ने जी भरकर पानी पिया और खुशी-खुशी उड़ गया।",
      "इस कहानी से सीख मिलती है — जहाँ चाह होती है, वहाँ राह मिल जाती है। बुद्धि से काम करने वाला कभी हारता नहीं।",
    ],
    fallbackQuiz: [
      {
        question: "कौवे की चोंच घड़े के पानी तक क्यों नहीं पहुँच रही थी?",
        options: ["घड़ा टूटा हुआ था", "पानी बहुत नीचे था", "कौवा उड़ नहीं सकता था", "घड़े में पानी था ही नहीं"],
        correctIndex: 1,
        explanation: "घड़े में पानी कम था और बहुत नीचे था, इसलिए चोंच पानी तक नहीं पहुँचती थी।",
      },
      {
        question: "पानी ऊपर लाने के लिए कौवे ने घड़े में क्या डाला?",
        options: ["रेत", "लकड़ियाँ", "कंकड़-पत्थर", "पत्ते"],
        correctIndex: 2,
        explanation: "कौवे ने एक-एक कंकड़ डालकर पानी का तल ऊपर उठा दिया।",
      },
      {
        question: "इस कहानी की सीख क्या है?",
        options: [
          "प्यासे रहने से काम चल जाता है",
          "जहाँ चाह है, वहाँ राह है",
          "घड़ा हमेशा ऊँचा रखना चाहिए",
          "गर्मी में उड़ना नहीं चाहिए",
        ],
        correctIndex: 1,
        explanation: "बुद्धि और धैर्य से हर मुश्किल का रास्ता निकल आता है।",
      },
    ],
    funFact: "कौवों को दुनिया के सबसे चतुर पक्षियों में गिना जाता है — वे औज़ार बनाना और गिनती तक सीख सकते हैं!",
  },
  {
    id: "panch-03",
    bookId: "panchatantra",
    title: "बंदर और मगरमच्छ",
    lang: "hi",
    estMinutes: 4,
    paragraphs: [
      "नदी किनारे एक जामुन के पेड़ पर एक बंदर रहता था। रोज़ उसका दोस्त मगरमच्छ नदी से आता और मीठे जामुन खाकर जाता। बंदर उसे खूब सारे जामुन खिलाता।",
      "एक दिन मगरमच्छ ने अपनी पत्नी को बताया कि बंदर कितने मीठे जामुन खिलाता है। पत्नी बोली, जो रोज़ इतने मीठे जामुन खाता है, उसका दिल कितना मीठा होगा! मुझे वही दिल चाहिए।",
      "मगरमच्छ की पत्नी ज़िद करने लगी। बेचारा मगरमच्छ बंदर को अपने घर खाना खाने के लिए न्योता देने आया, मन में लालच भरा हुआ।",
      "बंदर उसकी पीठ पर बैठकर नदी पार करने लगा। बीच नदी में मगरमच्छ ने सच बता दिया — मेरी पत्नी तुम्हारा दिल मांगती है।",
      "बंदर घबराया नहीं। वह बोला, अरे! यह तो पहले बता देना था। हम बंदर अपना दिल हमेशा पेड़ पर लटका कर रखते हैं। चलो वापस, मैं अभी ला देता हूँ।",
      "मगरमच्छ उसे वापस किनारे ले आया। बंदर पेड़ पर कूद गया और हँसकर बोला — दोस्त, मुसीबत में बुद्धि ही सबसे बड़ा साथी है। इस कहानी से सीख मिलती है कि लालच में फँसकर बुद्धि नहीं हारनी चाहिए।",
    ],
    fallbackQuiz: [
      {
        question: "मगरमच्छ की पत्नी बंदर से क्या माँगने लगी?",
        options: ["जामुन", "उसका दिल", "पेड़ का फल", "एक नया घर"],
        correctIndex: 1,
        explanation: "पत्नी ने कहा — जो इतने मीठे जामुन खाता है, उसका दिल कितना मीठा होगा, वही लाओ!",
      },
      {
        question: "बीच नदी में फँसकर बंदर ने खुद को कैसे बचाया?",
        options: [
          "तैरकर भाग गया",
          "मगरमच्छ से लड़ पड़ा",
          "कहा कि दिल पेड़ पर लटका है, वापस चलो",
          "ऊँची आवाज़ में चिल्लाया",
        ],
        correctIndex: 2,
        explanation: "बंदर की सूझबूझ ने उसे लालची दोस्त की चाल से बचा लिया।",
      },
      {
        question: "इस कहानी की सीख क्या है?",
        options: [
          "नदी में तैरना नहीं सीखना चाहिए",
          "मुसीबत में बुद्धि से काम लेना चाहिए",
          "दोस्तों पर कभी भरोसा नहीं करना",
          "मीठे जामुन नहीं खाने चाहिए",
        ],
        correctIndex: 1,
        explanation: "संकट के समय घबराहट नहीं, समझदारी सबसे बड़ी ताकत है।",
      },
    ],
    funFact: "पंचतंत्र की यह कहानी दुनिया भर की लोककथाओं में मिलती है — धोखे से बचने के लिए बुद्धि का इस्तेमाल हर संस्कृति सिखाती है।",
  },
  {
    id: "alice-01",
    bookId: "alice",
    title: "Down the Rabbit-Hole",
    lang: "en",
    estMinutes: 4,
    paragraphs: [
      "Alice was sitting with her sister on the grass, but she was bored. The book her sister was reading had no pictures in it, and Alice thought a book without pictures was not interesting at all.",
      "Suddenly, a White Rabbit in a waistcoat ran by. Alice heard it say, \"Oh dear! Oh dear! I shall be late!\" The Rabbit took a watch out of its waistcoat pocket and hurried on.",
      "Wondering what it could be late for, Alice ran after it. The Rabbit jumped down a large rabbit-hole, and Alice went down after it — without once stopping to think how she would get out again.",
      "Down, down, down she fell. She passed shelves and cupboards, and even tried to read a label that said \"ORANGE MARMALADE\", but it said \"EMPTY\". At last — thump! — she landed on a pile of dry leaves.",
      "She found herself in a long hall with many locked doors. Behind a curtain she discovered a tiny door, only fifteen inches high. Through it she saw the loveliest garden anyone could wish for.",
      "On a three-legged glass table there was a tiny golden key. It opened the little door — but Alice was far too big to fit through! Then she saw a small bottle labelled \"DRINK ME\". Bravely, she drank. At once she began to shrink…",
    ],
    fallbackQuiz: [
      {
        question: "Why did Alice run after the White Rabbit?",
        options: [
          "It was carrying her book",
          "It said it would be late, and she was curious",
          "Her sister told her to",
          "It dropped its watch",
        ],
        correctIndex: 1,
        explanation: "The Rabbit kept saying it was late, and Alice wanted to know late for what.",
      },
      {
        question: "What did Alice find in the long hall?",
        options: [
          "A tea party",
          "Many locked doors and a tiny door to a garden",
          "The White Rabbit's house",
          "A staircase going up",
        ],
        correctIndex: 1,
        explanation: "The hall had locked doors; behind the curtain was a tiny door to the loveliest garden.",
      },
      {
        question: "What problem did Alice have after drinking from the bottle?",
        options: [
          "She grewgiant-sized",
          "She fell asleep",
          "She shrank too small to reach the key",
          "She forgot her name",
        ],
        correctIndex: 2,
        explanation: "She shrank quickly, and the golden key was left on the table out of her reach.",
      },
    ],
    funFact: "Lewis Carroll wrote Alice's Adventures in Wonderland in 1865 for a real girl named Alice Liddell — and it has never been out of print since!",
  },
  {
    id: "alice-02",
    bookId: "alice",
    title: "The Pool of Tears",
    lang: "en",
    estMinutes: 4,
    paragraphs: [
      "Alice found herself in a pool of her own tears. She had cried a whole pool while she was looking for the little key, and now she was swimming in it.",
      "Just then a Mouse splashed up beside her. \"Would you like to hear a dry story?\" Alice asked politely, hoping the Mouse meant a story that was dry — not wet! The Mouse began at once, in a very solemn voice.",
      "Soon other animals were splashing around them: a Duck, a Dodo, a Lory, and an Eaglet. Alice told them her adventures, and they listened — though the Mouse kept looking at its watch and fidgeting.",
      "Suddenly everyone wanted to get dry. The Dodo suggested a Caucus-race: everybody should run in a circle, whenever they liked, and nobody would say \"Ready — go!\"",
      "They ran round and round for about half an hour, until they were all quite dry again. Alice was so out of breath that she could hardly talk.",
      "Then the Dodo decided who had won. Everyone crowded round, asking, \"But who has won?\" The Dodo pointed at Alice. \"YOU must give the prizes,\" it said. So Alice gave each animal a sweet from her pocket — and that was the end of the race.",
    ],
    fallbackQuiz: [
      {
        question: "What was the pool made of?",
        options: [
          "Rainwater",
          "Alice's own tears",
          "Orange juice",
          "The Rabbit's bath",
        ],
        correctIndex: 1,
        explanation: "Alice had cried so much looking for the little key that she ended up swimming in her own tears.",
      },
      {
        question: "What was the Caucus-race?",
        options: [
          "A race in a circle where everyone starts when they like",
          "A swimming competition",
          "A race to the garden door",
          "A guessing game about the Mouse",
        ],
        correctIndex: 0,
        explanation: "The Dodo's race had no start signal — you simply ran in a circle whenever you felt like it.",
      },
      {
        question: "Who won the Caucus-race, according to the Dodo?",
        options: ["The Mouse", "The Dodo itself", "Alice", "The Eaglet"],
        correctIndex: 2,
        explanation: "The Dodo pointed at Alice and made her give out the prizes — sweets from her pocket.",
      },
    ],
    funFact: "The 'Caucus-race' is a gentle joke about grown-ups arguing endlessly and deciding nothing — Carroll himself was a mathematician who loved word games.",
  },
  {
    id: "alice-03",
    bookId: "alice",
    title: "A Mad Tea-Party",
    lang: "en",
    estMinutes: 4,
    paragraphs: [
      "Alice wandered on and found a house, and in front of it a table set for tea. Three creatures were having tea: the Hatter, the March Hare, and a Dormouse fast asleep between them.",
      "\"Come and have some tea,\" said the March Hare. Alice sat down, but there was nothing on her place except an empty cup. \"There is no room!\" they cried when she tried to sit. \"There's plenty of room!\" Alice said indignantly, and sat down anyway.",
      "The Hatter asked her a riddle: \"Why is a raven like a writing-desk?\" Alice thought hard, but she could not answer. She was glad when the Hatter changed the subject.",
      "The tea things kept travelling round the table as the creatures changed places. The Dormouse mumbled a story about three sisters who lived at the bottom of a treacle-well — and then fell asleep again in the teapot.",
      "Alice decided she had had enough of this mad tea-party. \"I think you might do something better with the time,\" she said, \"than waste it asking riddles that have no answer.\" And she walked away.",
      "As she left, the Hatter shouted after her, \"Your hair wants cutting!\" — which Alice thought was a very rude thing to say.",
    ],
    fallbackQuiz: [
      {
        question: "Who was having the tea-party when Alice arrived?",
        options: [
          "The Queen and the King",
          "The Hatter, the March Hare, and a Dormouse",
          "The White Rabbit and the Mouse",
          "Her sister and three friends",
        ],
        correctIndex: 1,
        explanation: "The Hatter, the March Hare, and a sleepy Dormouse were at the table in front of the house.",
      },
      {
        question: "What riddle did the Hatter ask Alice?",
        options: [
          "Why is a raven like a writing-desk?",
          "How many cups are on the table?",
          "What time is the tea-party?",
          "Where does the Dormouse sleep?",
        ],
        correctIndex: 0,
        explanation: "Alice thought hard but could not solve the Hatter's famous riddle.",
      },
      {
        question: "How did Alice feel about the tea-party at the end?",
        options: [
          "She loved it and stayed for more tea",
          "She was bored and walked away",
          "She fell asleep like the Dormouse",
          "She asked for the riddle's answer",
        ],
        correctIndex: 1,
        explanation: "Alice decided she had had enough and walked away from the mad tea-party.",
      },
    ],
    funFact: "The Hatter's riddle has no correct answer in the book — readers have been debating it for over 150 years, and Carroll later suggested one just to end the argument!",
  },
  {
    id: "prem-01",
    bookId: "premchand",
    title: "ईदगाह — हामिद की सीख",
    lang: "hi",
    estMinutes: 4,
    paragraphs: [
      "रमज़ान के बाद ईद का दिन था। छोटे से गाँव में सब बच्चे नए कपड़े पहनकर ईदगाह की ओर चल पड़े। चार साल का हामिद भी अपनी दादी के साथ चला, जेब में तीन पैसे रखकर।",
      "मेले में मिठाई, खिलौने और चूड़ियों की दुकानें सजी थीं। बाकी बच्चे खिलौने और मिठाइयाँ खरीदने लगे, लेकिन हामिद सोचता रहा। वह सबके लिए कुछ न कुछ उपयोगी लेना चाहता था।",
      "तभी उसकी नज़र चिमटे पर पड़ी। उसने सोचा — दादी रोटियाँ सेंकते समय अक्सर उँगलियाँ जला लेती हैं क्योंकि चिमटा नहीं है। उसने तीनों पैसे का चिमटा खरीद लिया।",
      "बच्चे हँसने लगे — चिमटा भी कोई ईदी है? लेकिन हामिद मुस्कुराता रहा। उसे लगा, दादी को यह बहुत काम आएगा।",
      "घर लौटकर जब दादी ने चिमटा देखा तो उनकी आँखें भर आईं। उन्होंने हामिद को गले लगा लिया और दुआएँ दीं।",
      "इस कहानी से सीख मिलती है — तोहफ़ा बड़ा या छोटा नहीं होता, उसे देने वाले का दिल बड़ा होना चाहिए। हामिद ने दिखाया कि सच्चा प्यार समझदारी से काम करता है।",
    ],
    fallbackQuiz: [
      {
        question: "हामिद के पास मेले के लिए कितने पैसे थे?",
        options: ["एक रुपया", "तीन पैसे", "दस पैसे", "पचास पैसे"],
        correctIndex: 1,
        explanation: "मेले में जाने से पहले दादी ने हामिद को तीन पैसे दिए थे।",
      },
      {
        question: "हामिद ने अपने तीनों पैसे किस चीज़ पर खर्च किए?",
        options: ["मिठाई पर", "खिलौने पर", "चिमटे पर", "चूड़ियों पर"],
        correctIndex: 2,
        explanation: "उसने दादी के लिए चिमटा खरीदा, ताकि उनकी उँगलियाँ न जलें।",
      },
      {
        question: "इस कहानी की सबसे बड़ी सीख क्या है?",
        options: [
          "मिठाई सबसे अच्छी चीज़ है",
          "तोहफ़े का मूल्य उसके भाव में है",
          "मेले में पैसे खर्च नहीं करने चाहिए",
          "बच्चों को खिलौने नहीं लेने चाहिए",
        ],
        correctIndex: 1,
        explanation: "छोटा-सा चिमटा भी दादी के लिए सबसे कीमती तोहफ़ा बन गया — क्योंकि इसमें प्यार था।",
      },
    ],
    funFact: "प्रेमचंद को 'कथा सम्राट' कहा जाता है। 'ईदगाह' उनकी सबसे प्रसिद्ध कहानियों में है और कई भाषाओं में अनूदित हो चुकी है।",
  },
  {
    id: "prem-02",
    bookId: "premchand",
    title: "नमक का दरोगा",
    lang: "hi",
    estMinutes: 4,
    paragraphs: [
      "पंडित अलोपीदीन नमक विभाग के दरोगा थे। उनका काम था — नमक की तस्करी रोकना और सरकारी नियमों का पालन कराना।",
      "अलोपीदीन बहुत सख्त थे। वह रिश्वत बिल्कुल नहीं लेते थे। बड़े-बड़े ज़मींदार और व्यापारी भी उनसे डरते थे, क्योंकि वह छोटी से छोटी गड़बड़ी भी पकड़ लेते थे।",
      "एक रात गश्त के दौरान उन्होंने देखा कि एक नाव में नमक लदा जा रहा है। उन्होंने नाव को रोक लिया और माल की जाँच शुरू कर दी।",
      "जाँच में पता चला कि नाव में सरकारी दस्तावेज़ों के बिना नमक ले जाया जा रहा था। अलोपीदीन ने नाव को वहीं रोक दिया और माल ज़ब्त कर लिया।",
      "बाद में ज़मींदारों ने उन्हें रिश्वत देने की कोशिश की, लेकिन अलोपीदीन टस से मस नहीं हुए। उन्होंने कहा — मेरा काम ईमानदारी से करना है, रिश्वत से नहीं।",
      "इस कहानी का संदेश स्पष्ट है — सच्ची इज़्ज़त पैसे से नहीं, ईमानदारी और कर्तव्यनिष्ठा से मिलती है। अलोपीदीन गरीब ज़रूर थे, लेकिन उनका सिर हमेशा ऊँचा रहा।",
    ],
    fallbackQuiz: [
      {
        question: "पंडित अलोपीदीन किस विभाग के दरोगा थे?",
        options: ["रेलवे", "नमक विभाग", "शिक्षा विभाग", "वन विभाग"],
        correctIndex: 1,
        explanation: "वह नमक विभाग के दरोगा थे और नमक की तस्करी रोकते थे।",
      },
      {
        question: "अलोपीदीन की सबसे बड़ी पहचान क्या थी?",
        options: ["वह बहुत अमीर थे", "वह बहुत सख्त और ईमानदार थे", "वह सबको माफ़ कर देते थे", "वह गाँव के सरपंच थे"],
        correctIndex: 1,
        explanation: "वह सख्त स्वभाव के थे और रिश्वत को कभी हाथ नहीं लगाते थे।",
      },
      {
        question: "इस कहानी से क्या सीख मिलती है?",
        options: [
          "रिश्वत लेना ही कामयाबी है",
          "ईमानदारी और कर्तव्य से इज़्ज़त मिलती है",
          "ज़मींदारों से डरना चाहिए",
          "नाव की जाँच नहीं करनी चाहिए",
        ],
        correctIndex: 1,
        explanation: "सच्चा सम्मान धन से नहीं, ईमानदारी और अपने कर्तव्य से मिलता है।",
      },
    ],
    funFact: "प्रेमचंद ने 'नमक का दरोगा' में दिखाया है कि एक ईमानदार अफ़सर पूरे समाज के लिए मिसाल बन सकता है — यह कहानी आज भी पाठ्यक्रमों में पढ़ाई जाती है।",
  },
  {
    id: "prem-03",
    bookId: "premchand",
    title: "कबीर के दोहे",
    lang: "hi",
    estMinutes: 3,
    paragraphs: [
      "कबीर दास पंद्रहवीं सदी के एक महान संत-कवि थे। उन्होंने अपने दोहों में सरल भाषा में जीवन की गहरी बातें कही हैं। उनके दोहे आज भी हर घर में सुने जाते हैं।",
      "कबीर कहते हैं — 'बुरा जो देखन मैं चला, बुरा न मिलिया कोय। जो दिल खोजा आपना, मुझसे बुरा न कोय।' अर्थात दूसरों की बुराई देखने निकले तो कोई बुरा नहीं मिला, लेकिन जब अपने दिल में झाँका तो सबसे बुरा मैं खुद ही निकला।",
      "एक और प्रसिद्ध दोहा है — 'गुरु गोविंद दोऊ खड़े, काके लागूं पाए। बलिहारी गुरु आपने, गोविंद दियो बताए।' यहाँ कबीर कहते हैं कि गुरु और ईश्वर दोनों खड़े हों तो पहले गुरु के पैर छूने चाहिए, क्योंकि गुरु ने ही ईश्वर का रास्ता दिखाया।",
      "कबीर का एक दोहा और है — 'काल करे सो आज कर, आज करे सो अब। पल में प्रलय होएगी, बहुरि करेगा कब।' यानी जो काम कल करना है, उसे आज कर लो; जो आज करना है, उसे अभी कर लो। समय का कोई भरोसा नहीं।",
      "कबीर ने जाति-पाति और दिखावे का विरोध किया। उन्होंने कहा कि इंसान की पहचान उसके कर्म से होती है, जन्म से नहीं।",
      "इन दोहों से हमें आत्मनिरीक्षण, गुरु का सम्मान, समय की कद्र और मानवता का पाठ मिलता है। छोटी-छोटी पंक्तियों में जीवन का बड़ा सत्य — यही कबीर की महानता है।",
    ],
    fallbackQuiz: [
      {
        question: "'बुरा जो देखन मैं चला' वाले दोहे का अर्थ क्या है?",
        options: [
          "दूसरों की बुराई खोजने से वह मिल जाती है",
          "अपने मन की बुराई पहले देखनी चाहिए",
          "दुनिया में कोई बुरा है ही नहीं",
          "सबसे ज़्यादा बुरा पड़ोसी होता है",
        ],
        correctIndex: 1,
        explanation: "कबीर कहते हैं कि जब मनुष्य अपने भीतर झाँकता है, तब उसे अपनी कमियाँ दिखती हैं।",
      },
      {
        question: "'काल करे सो आज कर' दोहे में कबीर क्या कह रहे हैं?",
        options: [
          "काम कल पर टालना चाहिए",
          "हर काम समय पर, बिना टाले करना चाहिए",
          "जल्दी काम करने से नुकसान होता है",
          "समय की कोई कीमत नहीं",
        ],
        correctIndex: 1,
        explanation: "समय का भरोसा नहीं है — आज का काम अभी करना चाहिए।",
      },
      {
        question: "कबीर के अनुसार इंसान की असली पहचान किससे होती है?",
        options: ["उसकी जाति से", "उसके पैसे से", "उसके कर्मों से", "उसके कपड़ों से"],
        correctIndex: 2,
        explanation: "कबीर ने सिखाया कि मनुष्य बड़ा उसके कर्मों से होता है, जन्म या जाति से नहीं।",
      },
    ],
    funFact: "कबीर के दोहे पाँच सौ साल से ज़्यादा समय से बोले-पढ़े जा रहे हैं — और आज भी भारतीय स्कूलों की किताबों में शामिल हैं!",
  },
];

export function bookById(id: string): Book | undefined {
  return BOOKS.find((b) => b.id === id);
}

export function passageById(id: string): Passage | undefined {
  return PASSAGES.find((p) => p.id === id);
}
