// Every country Merqt accepts: code, name, dialling code and usual currency.
// Businesses can pick another currency, since many price in dollars or euros.
const COUNTRY_ROWS =
  'AF|Afghanistan|93|AFN;AL|Albania|355|ALL;DZ|Algeria|213|DZD;AD|Andorra|376|EUR;AO|Angola|244|AOA;AG|Antigua and Barbuda|1|XCD;AR|Argentina|54|ARS;' +
  'AM|Armenia|374|AMD;AW|Aruba|297|AWG;AU|Australia|61|AUD;AT|Austria|43|EUR;AZ|Azerbaijan|994|AZN;BS|Bahamas|1|BSD;BH|Bahrain|973|BHD;' +
  'BD|Bangladesh|880|BDT;BB|Barbados|1|BBD;BY|Belarus|375|BYN;BE|Belgium|32|EUR;BZ|Belize|501|BZD;BJ|Benin|229|XOF;BM|Bermuda|1|BMD;BT|Bhutan|975|BTN;' +
  'BO|Bolivia|591|BOB;BA|Bosnia and Herzegovina|387|BAM;BW|Botswana|267|BWP;BR|Brazil|55|BRL;VG|British Virgin Islands|1|USD;BN|Brunei|673|BND;' +
  'BG|Bulgaria|359|EUR;BF|Burkina Faso|226|XOF;BI|Burundi|257|BIF;KH|Cambodia|855|KHR;CM|Cameroon|237|XAF;CA|Canada|1|CAD;CV|Cape Verde|238|CVE;' +
  'KY|Cayman Islands|1|KYD;CF|Central African Republic|236|XAF;TD|Chad|235|XAF;CL|Chile|56|CLP;CN|China|86|CNY;CO|Colombia|57|COP;KM|Comoros|269|KMF;' +
  'CG|Congo|242|XAF;CR|Costa Rica|506|CRC;CI|Côte d’Ivoire|225|XOF;HR|Croatia|385|EUR;CU|Cuba|53|CUP;CW|Curaçao|599|XCG;CY|Cyprus|357|EUR;' +
  'CZ|Czechia|420|CZK;DK|Denmark|45|DKK;DJ|Djibouti|253|DJF;DM|Dominica|1|XCD;DO|Dominican Republic|1|DOP;CD|DR Congo|243|CDF;EC|Ecuador|593|USD;' +
  'EG|Egypt|20|EGP;SV|El Salvador|503|USD;GQ|Equatorial Guinea|240|XAF;ER|Eritrea|291|ERN;EE|Estonia|372|EUR;SZ|Eswatini|268|SZL;ET|Ethiopia|251|ETB;' +
  'FO|Faroe Islands|298|DKK;FJ|Fiji|679|FJD;FI|Finland|358|EUR;FR|France|33|EUR;GF|French Guiana|594|EUR;PF|French Polynesia|689|XPF;GA|Gabon|241|XAF;' +
  'GM|Gambia|220|GMD;GE|Georgia|995|GEL;DE|Germany|49|EUR;GH|Ghana|233|GHS;GI|Gibraltar|350|GIP;GR|Greece|30|EUR;GL|Greenland|299|DKK;GD|Grenada|1|XCD;' +
  'GP|Guadeloupe|590|EUR;GU|Guam|1|USD;GT|Guatemala|502|GTQ;GG|Guernsey|44|GBP;GN|Guinea|224|GNF;GW|Guinea-Bissau|245|XOF;GY|Guyana|592|GYD;' +
  'HT|Haiti|509|HTG;HN|Honduras|504|HNL;HK|Hong Kong|852|HKD;HU|Hungary|36|HUF;IS|Iceland|354|ISK;IN|India|91|INR;ID|Indonesia|62|IDR;IR|Iran|98|IRR;' +
  'IQ|Iraq|964|IQD;IE|Ireland|353|EUR;IM|Isle of Man|44|GBP;IL|Israel|972|ILS;IT|Italy|39|EUR;JM|Jamaica|1|JMD;JP|Japan|81|JPY;JE|Jersey|44|GBP;' +
  'JO|Jordan|962|JOD;KZ|Kazakhstan|7|KZT;KE|Kenya|254|KES;KI|Kiribati|686|AUD;XK|Kosovo|383|EUR;KW|Kuwait|965|KWD;KG|Kyrgyzstan|996|KGS;LA|Laos|856|LAK;' +
  'LV|Latvia|371|EUR;LB|Lebanon|961|LBP;LS|Lesotho|266|LSL;LR|Liberia|231|LRD;LY|Libya|218|LYD;LI|Liechtenstein|423|CHF;LT|Lithuania|370|EUR;' +
  'LU|Luxembourg|352|EUR;MO|Macau|853|MOP;MG|Madagascar|261|MGA;MW|Malawi|265|MWK;MY|Malaysia|60|MYR;MV|Maldives|960|MVR;ML|Mali|223|XOF;MT|Malta|356|EUR;' +
  'MH|Marshall Islands|692|USD;MQ|Martinique|596|EUR;MR|Mauritania|222|MRU;MU|Mauritius|230|MUR;YT|Mayotte|262|EUR;MX|Mexico|52|MXN;FM|Micronesia|691|USD;' +
  'MD|Moldova|373|MDL;MC|Monaco|377|EUR;MN|Mongolia|976|MNT;ME|Montenegro|382|EUR;MA|Morocco|212|MAD;MZ|Mozambique|258|MZN;MM|Myanmar|95|MMK;' +
  'NA|Namibia|264|NAD;NR|Nauru|674|AUD;NP|Nepal|977|NPR;NL|Netherlands|31|EUR;NC|New Caledonia|687|XPF;NZ|New Zealand|64|NZD;NI|Nicaragua|505|NIO;' +
  'NE|Niger|227|XOF;NG|Nigeria|234|NGN;KP|North Korea|850|KPW;MK|North Macedonia|389|MKD;NO|Norway|47|NOK;OM|Oman|968|OMR;PK|Pakistan|92|PKR;' +
  'PW|Palau|680|USD;PS|Palestine|970|ILS;PA|Panama|507|USD;PG|Papua New Guinea|675|PGK;PY|Paraguay|595|PYG;PE|Peru|51|PEN;PH|Philippines|63|PHP;' +
  'PL|Poland|48|PLN;PT|Portugal|351|EUR;PR|Puerto Rico|1|USD;QA|Qatar|974|QAR;RE|Réunion|262|EUR;RO|Romania|40|RON;RU|Russia|7|RUB;RW|Rwanda|250|RWF;' +
  'KN|Saint Kitts and Nevis|1|XCD;LC|Saint Lucia|1|XCD;VC|Saint Vincent and the Grenadines|1|XCD;WS|Samoa|685|WST;SM|San Marino|378|EUR;' +
  'ST|São Tomé and Príncipe|239|STN;SA|Saudi Arabia|966|SAR;SN|Senegal|221|XOF;RS|Serbia|381|RSD;SC|Seychelles|248|SCR;SL|Sierra Leone|232|SLE;' +
  'SG|Singapore|65|SGD;SX|Sint Maarten|1|XCG;SK|Slovakia|421|EUR;SI|Slovenia|386|EUR;SB|Solomon Islands|677|SBD;SO|Somalia|252|SOS;ZA|South Africa|27|ZAR;' +
  'KR|South Korea|82|KRW;SS|South Sudan|211|SSP;ES|Spain|34|EUR;LK|Sri Lanka|94|LKR;SD|Sudan|249|SDG;SR|Suriname|597|SRD;SE|Sweden|46|SEK;' +
  'CH|Switzerland|41|CHF;SY|Syria|963|SYP;TW|Taiwan|886|TWD;TJ|Tajikistan|992|TJS;TZ|Tanzania|255|TZS;TH|Thailand|66|THB;TL|Timor-Leste|670|USD;' +
  'TG|Togo|228|XOF;TO|Tonga|676|TOP;TT|Trinidad and Tobago|1|TTD;TN|Tunisia|216|TND;TR|Türkiye|90|TRY;TM|Turkmenistan|993|TMT;' +
  'TC|Turks and Caicos Islands|1|USD;TV|Tuvalu|688|AUD;UG|Uganda|256|UGX;UA|Ukraine|380|UAH;AE|United Arab Emirates|971|AED;GB|United Kingdom|44|GBP;' +
  'US|United States|1|USD;VI|United States Virgin Islands|1|USD;UY|Uruguay|598|UYU;UZ|Uzbekistan|998|UZS;VU|Vanuatu|678|VUV;VA|Vatican City|39|EUR;' +
  'VE|Venezuela|58|USD;VN|Vietnam|84|VND;YE|Yemen|967|YER;ZM|Zambia|260|ZMW;ZW|Zimbabwe|263|USD'

const CURRENCY_ROWS =
  'AED|United Arab Emirates Dirham;AFN|Afghan Afghani;ALL|Albanian Lek;AMD|Armenian Dram;AOA|Angolan Kwanza;ARS|Argentine Peso;AUD|Australian Dollar;' +
  'AWG|Aruban Florin;AZN|Azerbaijani Manat;BAM|Bosnia-Herzegovina Convertible Mark;BBD|Barbadian Dollar;BDT|Bangladeshi Taka;BHD|Bahraini Dinar;' +
  'BIF|Burundian Franc;BMD|Bermudan Dollar;BND|Brunei Dollar;BOB|Bolivian Boliviano;BRL|Brazilian Real;BSD|Bahamian Dollar;BTN|Bhutanese Ngultrum;' +
  'BWP|Botswanan Pula;BYN|Belarusian Ruble;BZD|Belize Dollar;CAD|Canadian Dollar;CDF|Congolese Franc;CHF|Swiss Franc;CLP|Chilean Peso;CNY|Chinese Yuan;' +
  'COP|Colombian Peso;CRC|Costa Rican Colón;CUP|Cuban Peso;CVE|Cape Verdean Escudo;CZK|Czech Koruna;DJF|Djiboutian Franc;DKK|Danish Krone;' +
  'DOP|Dominican Peso;DZD|Algerian Dinar;EGP|Egyptian Pound;ERN|Eritrean Nakfa;ETB|Ethiopian Birr;EUR|Euro;FJD|Fijian Dollar;GBP|British Pound;' +
  'GEL|Georgian Lari;GHS|Ghanaian Cedi;GIP|Gibraltar Pound;GMD|Gambian Dalasi;GNF|Guinean Franc;GTQ|Guatemalan Quetzal;GYD|Guyanaese Dollar;' +
  'HKD|Hong Kong Dollar;HNL|Honduran Lempira;HTG|Haitian Gourde;HUF|Hungarian Forint;IDR|Indonesian Rupiah;ILS|Israeli New Shekel;INR|Indian Rupee;' +
  'IQD|Iraqi Dinar;IRR|Iranian Rial;ISK|Icelandic Króna;JMD|Jamaican Dollar;JOD|Jordanian Dinar;JPY|Japanese Yen;KES|Kenyan Shilling;KGS|Kyrgyz Som;' +
  'KHR|Cambodian Riel;KMF|Comorian Franc;KPW|North Korean Won;KRW|South Korean Won;KWD|Kuwaiti Dinar;KYD|Cayman Islands Dollar;KZT|Kazakhstani Tenge;' +
  'LAK|Laotian Kip;LBP|Lebanese Pound;LKR|Sri Lankan Rupee;LRD|Liberian Dollar;LSL|Lesotho Loti;LYD|Libyan Dinar;MAD|Moroccan Dirham;MDL|Moldovan Leu;' +
  'MGA|Malagasy Ariary;MKD|Macedonian Denar;MMK|Myanmar Kyat;MNT|Mongolian Tugrik;MOP|Macanese Pataca;MRU|Mauritanian Ouguiya;MUR|Mauritian Rupee;' +
  'MVR|Maldivian Rufiyaa;MWK|Malawian Kwacha;MXN|Mexican Peso;MYR|Malaysian Ringgit;MZN|Mozambican Metical;NAD|Namibian Dollar;NGN|Nigerian Naira;' +
  'NIO|Nicaraguan Córdoba;NOK|Norwegian Krone;NPR|Nepalese Rupee;NZD|New Zealand Dollar;OMR|Omani Rial;PEN|Peruvian Sol;PGK|Papua New Guinean Kina;' +
  'PHP|Philippine Peso;PKR|Pakistani Rupee;PLN|Polish Zloty;PYG|Paraguayan Guarani;QAR|Qatari Riyal;RON|Romanian Leu;RSD|Serbian Dinar;RUB|Russian Ruble;' +
  'RWF|Rwandan Franc;SAR|Saudi Riyal;SBD|Solomon Islands Dollar;SCR|Seychellois Rupee;SDG|Sudanese Pound;SEK|Swedish Krona;SGD|Singapore Dollar;' +
  'SLE|Sierra Leonean Leone;SOS|Somali Shilling;SRD|Surinamese Dollar;SSP|South Sudanese Pound;STN|São Tomé & Príncipe Dobra;SYP|Syrian Pound;' +
  'SZL|Swazi Lilangeni;THB|Thai Baht;TJS|Tajikistani Somoni;TMT|Turkmenistani Manat;TND|Tunisian Dinar;TOP|Tongan Paʻanga;TRY|Turkish Lira;' +
  'TTD|Trinidad & Tobago Dollar;TWD|New Taiwan Dollar;TZS|Tanzanian Shilling;UAH|Ukrainian Hryvnia;UGX|Ugandan Shilling;USD|US Dollar;UYU|Uruguayan Peso;' +
  'UZS|Uzbekistani Som;VND|Vietnamese Dong;VUV|Vanuatu Vatu;WST|Samoan Tala;XAF|Central African CFA Franc;XCD|East Caribbean Dollar;XCG|Caribbean Guilder;' +
  'XOF|West African CFA Franc;XPF|CFP Franc;YER|Yemeni Rial;ZAR|South African Rand;ZMW|Zambian Kwacha'

export type Country = { code: string; name: string; dial: string; currency: string }

export const DEFAULT_COUNTRY = 'NG'
export const DEFAULT_CURRENCY = 'NGN'

export const COUNTRIES: Country[] = COUNTRY_ROWS.split(';').map((row) => {
  const [code, name, dial, currency] = row.split('|')
  return { code, name, dial, currency }
})
const byCode = new Map(COUNTRIES.map((c) => [c.code, c]))

export const CURRENCIES = CURRENCY_ROWS.split(';').map((row) => {
  const [code, name] = row.split('|')
  return { code, name }
})

export const isCountry = (code: unknown): code is string => typeof code === 'string' && byCode.has(code)
export const isCurrency = (code: unknown): code is string => CURRENCIES.some((c) => c.code === code)
export const countryName = (code: string | null | undefined) => byCode.get(code ?? DEFAULT_COUNTRY)?.name ?? ''
export const currencyOf = (code: string) => byCode.get(code)?.currency ?? DEFAULT_CURRENCY
export const phoneExample = (code: string) => `+${byCode.get(code)?.dial ?? '234'} 800 000 0000`
