# Arquitetura inicial

## Princípios

- **Local-first:** IndexedDB é a única persistência. Não há backend, conta,
  telemetria ou sincronização externa.
- **Grafo, não árvore:** pessoas têm IDs estáveis e famílias apontam para esses
  registros. Uma pessoa pode participar de várias famílias sem duplicação.
- **Integridade antes de análise:** operações de domínio validam identificadores,
  referências e ciclos ancestrais antes de persistir.
- **Evolução explícita:** a versão do documento e a do banco são versionadas.
  Mudanças incompatíveis exigem migração, nunca descarte silencioso.

## Camadas

- `src/model.ts`: tipos, operações de domínio, validação e leitura de backup.
- `src/storage.ts`: adaptador IndexedDB isolado da interface.
- `src/main.ts`: interface e interações; salvamento automático local.
- `src/style.css`: temas, responsividade e preferência por movimento reduzido.
- `tests/`: testes determinísticos com grafos sintéticos.

Vite serve e empacota a aplicação; TypeScript valida tipos. Não foi adotado um
framework de UI: elementos HTML nativos são suficientes para esta primeira
entrega e evitam runtime adicional. O build estático usa `/linhara/` para Pages.

## Modelo do MVP

`Project` contém pessoas e famílias. Uma família agrupa zero ou mais parceiros
e filiações para filhos; cada filiação é `biological`, `adoptive` ou `unknown`.
Esse formato admite uniões múltiplas, dados de parceria incompletos e um mesmo
indivíduo em diferentes linhagens. A filiação vale para o núcleo inteiro.
Para tipos distintos por responsável, use núcleos separados.

Pessoas aceitam `alternateNames` e pessoas e famílias aceitam `events`.
Cada evento tem ID estável dentro do registro, título, data, lugar textual e
notas. Famílias também aceitam `notes`. São campos opcionais no documento v1.
A ausência desses campos equivale a listas ou textos vazios na interface.
A leitura não regrava o projeto nem altera o esquema IndexedDB.
Lugares não são normalizados.

Datas são texto livre para permitir aproximações sem inventar precisão. Não são
interpretadas como datas cronológicas e não devem alimentar cálculos.

## Persistência e migrações

Banco `linhara-local`, versão 1, store `projects`. O registro tem uma chave
interna separada do ID original do projeto. `onupgradeneeded` cria o store em
instalação nova; alterações estruturais futuras devem elevar a versão, migrar
compativelmente e adicionar testes de migração. Falhas de leitura ou escrita
são apresentadas à pessoa usuária.

Backup JSON contém o projeto completo e `schemaVersion`. Restauração valida o
esquema e as referências antes da confirmação de substituição. O [intercâmbio GEDCOM](gedcom.md) usa src/gedcom e o mesmo validador antes de substituir o projeto. Notas e indicadores de nascimento e falecimento são opcionais no modelo v1.

## Fontes e evidências

Os campos opcionais `sources` e `citations` são lidos como listas vazias quando
ausentes. O armazenamento continua v1, sem reescrever registros antigos ao abrir.
Cada citação registra uma avaliação manual independente. Apenas “Sem fonte”
usa `sourceId: null`. O destino contém tipo e ID do titular, mais o ID local do
evento ou da pessoa vinculada quando aplicável. Filiação identifica o vínculo
entre filho e núcleo familiar. Nascimento e falecimento pertencem à pessoa.
A edição de datas ou tipos preserva o vínculo e exige revisão humana das conclusões.
A validação impede referências órfãs ao importar, editar, excluir ou desvincular.
Referências são texto local, sem anexos e sem carregamento remoto.

## Motor de ancestrais comuns (etapa 6)

`src/kinship.ts` percorre famílias na direção filho → responsáveis e compara ancestrais por ID estável. Cada caminho mantém IDs, família e tipo de filiação. A própria pessoa é registrada como caminho de profundidade zero, permitindo reconhecer ancestralidade direta. Múltiplos caminhos para o mesmo indivíduo permanecem distintos sem duplicar o cadastro.

A busca limita profundidade (12), resultados (100), caminhos (2.000), expansões (10.000) e tempo (1.500 ms). Aceita `AbortSignal` para cancelamento cooperativo e cede o event loop periodicamente. Resultados parciais informam o motivo do limite. Ciclos são interrompidos por caminho como defesa adicional; a validação de domínio continua responsável por rejeitar ciclos na edição/importação.

Citações vinculadas a filiações, responsáveis e famílias são apresentadas com suas fontes, localizadores e avaliação. A ausência de citações é explícita. Filiação biológica, adotiva e desconhecida nunca é convertida entre categorias. Sobrenomes não participam da busca.

## Colapso de pedigree (etapa 7)

`src/pedigree.ts` percorre cada ocorrência ancestral por caminho, geração a geração. A pessoa de referência é a geração zero. Para cada ocorrência identificada, reúne IDs de responsáveis nas famílias em que aparece como filho; IDs repetidos para a mesma pessoa na mesma geração ocupam uma posição genealógica, não criam novos registros.

Cada geração informa posições totais (denominador), posições documentadas, IDs distintos, repetições (`documentadas - distintas`) e posições desconhecidas. A referência binária `2^n` é apenas comparativa. Se um registro apresentar mais de dois responsáveis, todos são mantidos como posições extras; não são forçados para o modelo binário. Não é exibido percentual de cobertura.

Posições sem pessoa identificada são propagadas como desconhecidas nas gerações seguintes, sem inventar identidades. Limites: profundidade máxima 12, 8.192 posições por geração e orçamento de 1.500 ms, com `AbortSignal`. Ciclos no caminho são interrompidos e contabilizados como posição não identificada. Filiações biológicas, adotivas e desconhecidas são percorridas como relações registradas, sem inferir consanguinidade.

## Limites e próximos módulos

Esta versão não oferece auditoria, visualização navegável de
grandes árvores ou análise matemática de endogamia. O motor de grafos futuro
deverá ser independente da UI e documentar cobertura, premissas e limites antes
de produzir coeficientes. Nenhuma inferência genética pode ser apresentada como
medição de DNA.

A [comparação oficial](https://www.rootsmagic.com/rootsmagic/essentials)
serve como referência funcional, sem alegação de paridade.


## Endogamia genealógica (etapa 8)

`src/inbreeding.ts` calcula o coeficiente genealógico de endogamia de Wright pela matriz de parentesco numerador `A`. Para o indivíduo `i`, com dois genitores biológicos `p1` e `p2`, `F_i = A[p1,p2]/2` e `A[i,i] = 1 + F_i`. Para cada indivíduo posterior à ordem ancestral, `A[i,j] = (A[p1,j] + A[p2,j])/2`. A matriz incorpora ancestrais endogâmicos e múltiplos caminhos sem enumerar loops, reduzindo o risco de dupla contagem.

Somente vínculos de filiação marcados como biológicos entram no cálculo. Pais são deduplicados por ID entre núcleos familiares. A pessoa analisada precisa ter exatamente dois genitores biológicos identificados. Mais de dois possíveis genitores em qualquer ponto da ascendência torna o caso ambíguo e bloqueia o coeficiente. Adoção e filiação desconhecida não são inferidas como biológicas.

Fundadores sem ascendência registrada são presumidos mutuamente não aparentados e não endogâmicos. Um ancestral com apenas um genitor biológico conhecido recebe um segundo genitor fundador presumido não aparentado. Portanto, qualquer valor numérico é condicional a essas hipóteses, não definitivo. Se a profundidade ou os limites impedirem alcançar todos os ancestrais, não é apresentado valor.

A interface informa número de ancestrais incluídos, profundidade, vínculos biológicos, fundadores presumidos, lacunas de genitor e vínculos não biológicos ignorados. O coeficiente descreve uma expectativa matemática sob o pedigree e não mede DNA, segmentos compartilhados, ancestralidade populacional ou parentesco genético observado. Datas textuais e sobrenomes não participam do cálculo.

Redes endogâmicas populacionais e análises de múltiplos casais ficam fora desta entrega.


## Auditoria, busca e desempenho (etapa 9)

`src/audit.ts` é um analisador puro e somente de leitura. Não chama operações de edição, não salva dados e não produz mutações. Os achados têm código, gravidade, entidade relacionada e descrição. A interface permite filtrar gravidade e abrir a ficha/família para revisão; nenhuma ação automática de reparo é oferecida.

### Regras e gravidade

- **Crítica:** IDs duplicados, referências de parceiro/filho quebradas, vínculos malformados, pessoa simultaneamente parceira e filha no mesmo núcleo, tipo de filiação inválido, ciclo de parentesco, nascimento posterior ao falecimento, genitor nascido depois do filho, genitor falecido antes do nascimento, fonte/citação com referência quebrada.
- **Atenção:** parceiro/filho repetido, mais de dois genitores biológicos, mesmo par com tipos de filiação conflitantes, evento fora do intervalo de vida, candidatos a duplicata e fatos explicitamente marcados como `Sem fonte`.
- **Informativa:** fatos sem citação associada. Ausência de citação no software não prova falsidade histórica.

### Datas e duplicatas

O parser reconhece ano isolado, ISO `YYYY-MM-DD`, GEDCOM `DD MMM YYYY`, `ABT/BEF/AFT`, `BET ... AND ...` e equivalentes simples em português. Comparações só geram alerta quando os intervalos são incompatíveis sem sobreposição. Datas livres não reconhecidas são contabilizadas e ignoradas, não interpretadas por aproximação automática.

Candidatos a duplicata usam nome normalizado e nascimento idêntico: data exata, ou ano junto com local de nascimento. O algoritmo não mescla fichas. Homônimos, gêmeos, grafias variantes, datas aproximadas, apelidos e pessoas com documentação incompleta podem causar falsos positivos ou falsos negativos.

### Worker e busca

`src/audit.worker.ts` executa a auditoria em Web Worker via `new Worker(new URL(..., import.meta.url))`. Se Worker não existir ou falhar, há fallback síncrono. O grafo visual já tem paginação e limite de 120 nós; por isso esta etapa não migra o layout da árvore para Worker. A busca usa `src/search.ts`, normalização sem acentos e índice `WeakMap` por objeto Project, reaproveitado nas telas de pessoas, pesquisa e navegador genealógico.

### Regressão e limites

Testes cobrem auditoria não destrutiva, parser de datas, busca indexada, edição de pessoas/famílias, backup JSON, ida e volta GEDCOM e cálculo de endogamia. Testes IndexedDB e GEDCOM existentes continuam sendo executados pela suíte completa. A auditoria não verifica conteúdo de documentos, autenticidade de fontes, identidade civil, validade jurídica, consanguinidade genética ou verdade de datas; depende da qualidade dos registros inseridos.
