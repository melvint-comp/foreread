# Silent upgrades: how unpinned packages change the results of shared notebooks

Ines Okafor-Reyes and Tomas Lindqvist, Institute for Computational Practice, Port Alder

## Abstract

Researchers often share the notebooks behind their results, and readers often assume that running one again will give the same numbers. Large registry analyses have changed clinical practice within days of appearing [3], so small shifts in a shared analysis can matter a great deal. We collected notebooks that were published alongside papers and ran each of them twice: once with the package versions that were current when the paper appeared, and once with the versions that a reader would install today. Many notebooks ran without any error and still gave different results. The differences were usually small, but in some cases they changed which result was reported as significant. Most of the notebooks we examined did not record the package versions they needed. We describe the kinds of change we saw, show how few of them produce a warning of any sort, and suggest what authors can do to make sure that a shared notebook still says what the paper says. We hope that this will help readers and reviewers to trust shared notebooks more.

## Introduction

A notebook that runs is not the same as a notebook that repeats. Calls for reproducible computing have asked authors to share code and data for more than a decade [1], and many now do. Sharing alone has not settled the matter: when the code of published studies is run again, much of it fails or gives different values [2].

Failure is at least visible. We are interested in the quieter case, in which a notebook finishes without complaint and prints a number that differs from the one in the paper. In our previous work we proposed a taxonomy of such changes. Here we measure how often they happen.

## Methods

We searched the supplementary files of papers published between 2021 and 2023 for notebooks. We kept notebooks that included their own data and that finished in less than one hour. This left 412 notebooks from 298 papers.

We ran each notebook in two environments. The first used the newest package versions available on the day the paper was published. The second used the newest versions available on 1 June 2026. We compared every printed number to three significant figures. The scripts are at https://github.com/okafor-reyes/silent-upgrades.

## Results

Of the 412 notebooks, 331 finished in both environments. Among those, 74 printed at least one different number, which is 22 percent. No warning was shown in 61 of the 74.

Fig. 1 shows the size of the differences. Most were below one percent. In 9 notebooks, a p-value crossed 0.05 in one direction or the other. The changes were caused by new default settings in statistical packages.

Only 58 of the 412 notebooks recorded exact package versions. None of those 58 printed a different number.

## Discussion

About one notebook in five, among those that still ran, no longer said what its paper said. Earlier surveys of public notebooks found that few of them declare their dependencies [4], and our sample agrees.

Recording exact versions was enough to prevent the problem in every case we saw. It takes one command and adds one file. Journals that already ask for code could ask for that file as well.

## Acknowledgements

We thank the Port Alder computing group for machine time.

## References

1. Peng RD. Reproducible research in computational science. Science. 2011;334:1226-1227. doi:10.1126/science.1213847
2. Stodden V, Seiler J, Ma Z. An empirical analysis of journal policy effectiveness for computational reproducibility. PNAS. 2018;115:2584-2589. doi:10.1073/pnas.1708290115
3. Mehra MR, Desai SS, Ruschitzka F, Patel AN. Hydroxychloroquine or chloroquine with or without a macrolide for treatment of COVID-19: a multinational registry analysis. The Lancet. 2020. doi:10.1016/S0140-6736(20)31180-6
4. Pimentel JF, Murta L, Braganholo V, Freire J. A large-scale study about quality and reproducibility of Jupyter notebooks. MSR 2019. doi:10.1109/MSR.2019.00077
